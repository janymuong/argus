'''
Loads the Argus ONNX model once and exposes prediction through get_model().
The ONNX Runtime session is cached rather than recreated per request.
'''

from pathlib import Path

import numpy as np
import onnxruntime as ort
from django.conf import settings
from PIL import Image


# ImageNet normalization statistics.
# These must remain aligned with model/train.py.
_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


class ModelContractError(RuntimeError):
    """Raised when the ONNX model or its predictions violate expectations."""


class ArgusModel:
    """Thin, validated wrapper around an ONNX Runtime DR classifier."""

    def __init__(self, model_path):
        self.model_path = Path(model_path)
        self.class_names = tuple(settings.ARGUS_CLASS_NAMES)
        self.img_size = int(settings.ARGUS_IMG_SIZE)

        if not self.class_names:
            raise ModelContractError(
                "ARGUS_CLASS_NAMES cannot be empty."
            )

        if len(self.class_names) != 5:
            raise ModelContractError(
                "The Argus classifier must have exactly five classes."
            )

        if len(set(self.class_names)) != len(self.class_names):
            raise ModelContractError(
                "ARGUS_CLASS_NAMES contains duplicate class names."
            )

        if self.img_size <= 0:
            raise ModelContractError(
                "ARGUS_IMG_SIZE must be a positive integer."
            )

        try:
            self.session = ort.InferenceSession(
                str(self.model_path),
                providers=["CPUExecutionProvider"],
            )
        except Exception as exc:
            raise ModelContractError(
                f"Could not load ONNX model: {self.model_path}"
            ) from exc

        self._validate_model_contract()

    @staticmethod
    def _is_dynamic_dimension(dimension):
        return dimension is None or isinstance(dimension, str)

    def _validate_model_contract(self):
        """Validate the model's declared ONNX input and output."""

        inputs = self.session.get_inputs()
        outputs = self.session.get_outputs()

        if len(inputs) != 1:
            raise ModelContractError(
                f"Expected one model input; found {len(inputs)}."
            )

        if len(outputs) != 1:
            raise ModelContractError(
                f"Expected one model output; found {len(outputs)}."
            )

        model_input = inputs[0]
        model_output = outputs[0]

        if model_input.type != "tensor(float)":
            raise ModelContractError(
                "Model input must be a float32 tensor."
            )

        if model_output.type != "tensor(float)":
            raise ModelContractError(
                "Model output must be a float32 tensor."
            )

        input_shape = model_input.shape

        if len(input_shape) != 4:
            raise ModelContractError(
                f"Expected NCHW model input; received {input_shape}."
            )

        batch_size = input_shape[0]

        if (
            not self._is_dynamic_dimension(batch_size)
            and batch_size != 1
        ):
            raise ModelContractError(
                "Model input must support a batch size of one."
            )

        expected_input_dimensions = [
            3,
            self.img_size,
            self.img_size,
        ]

        if input_shape[1:] != expected_input_dimensions:
            raise ModelContractError(
                "Model input dimensions do not match the configured "
                f"image size. Expected [batch, {expected_input_dimensions}], "
                f"received {input_shape}."
            )

        output_shape = model_output.shape

        if len(output_shape) != 2:
            raise ModelContractError(
                f"Expected [batch, classes] model output; "
                f"received {output_shape}."
            )

        output_batch_size = output_shape[0]

        if (
            not self._is_dynamic_dimension(output_batch_size)
            and output_batch_size != 1
        ):
            raise ModelContractError(
                "Model output must support a batch size of one."
            )

        if output_shape[1] != len(self.class_names):
            raise ModelContractError(
                "Model output class count does not match "
                f"ARGUS_CLASS_NAMES ({len(self.class_names)})."
            )

        self.input_name = model_input.name
        self.output_name = model_output.name

    def _preprocess(self, image: Image.Image) -> np.ndarray:
        """Convert a PIL image into the model's expected input tensor."""

        if not isinstance(image, Image.Image):
            raise TypeError(
                "Expected a PIL Image as inference input."
            )

        # Match the training pipeline's 224x224 bilinear resize.
        image = image.convert("RGB").resize(
            (self.img_size, self.img_size),
            resample=Image.Resampling.BILINEAR,
        )

        arr = np.asarray(image, dtype=np.float32)
        arr = arr / np.float32(255.0)

        arr = (arr - _MEAN) / _STD

        # HWC -> CHW -> NCHW
        arr = arr.transpose(2, 0, 1)
        arr = np.expand_dims(arr, axis=0)

        return np.ascontiguousarray(arr, dtype=np.float32)

    def predict(self, image: Image.Image):
        """Run inference and return the established prediction structure."""

        input_tensor = self._preprocess(image)

        try:
            outputs = self.session.run(
                [self.output_name],
                {self.input_name: input_tensor},
            )
        except Exception as exc:
            raise ModelContractError(
                "ONNX inference execution failed."
            ) from exc

        if not isinstance(outputs, (list, tuple)) or len(outputs) != 1:
            raise ModelContractError(
                "ONNX model returned an unexpected output structure."
            )

        logits_batch = np.asarray(outputs[0])

        expected_shape = (1, len(self.class_names))

        if logits_batch.shape != expected_shape:
            raise ModelContractError(
                f"Expected model output shape {expected_shape}; "
                f"received {logits_batch.shape}."
            )

        if not np.issubdtype(logits_batch.dtype, np.number):
            raise ModelContractError(
                "Model output must contain numeric values."
            )

        logits = logits_batch[0].astype(np.float64, copy=False)

        if not np.all(np.isfinite(logits)):
            raise ModelContractError(
                "Model returned NaN or infinite logits."
            )

        # Numerically stable softmax.
        shifted_logits = logits - np.max(logits)
        exp = np.exp(shifted_logits)
        denominator = np.sum(exp)

        if not np.isfinite(denominator) or denominator <= 0:
            raise ModelContractError(
                "Model returned invalid prediction scores."
            )

        probs = exp / denominator

        if not np.all(np.isfinite(probs)):
            raise ModelContractError(
                "Model returned invalid probabilities."
            )

        if not np.isclose(np.sum(probs), 1.0, atol=1e-6):
            raise ModelContractError(
                "Prediction probabilities do not sum to one."
            )

        predicted_idx = int(np.argmax(probs))

        # Preserve the existing return structure for schema.py.
        return {
            "predicted_class": self.class_names[predicted_idx],
            "predicted_index": predicted_idx,
            "confidence": float(probs[predicted_idx]),
            "all_probabilities": {
                name: float(probability)
                for name, probability in zip(
                    self.class_names,
                    probs,
                )
            },
        }


# Lazy, process-level model cache.
_model_instance = None


def get_model() -> ArgusModel:
    """Return the cached model, loading it only when first requested."""

    global _model_instance

    if _model_instance is None:
        model_path = Path(settings.ARGUS_MODEL_PATH)

        if not model_path.is_file():
            raise FileNotFoundError(
                f"Argus model not found at {model_path}. "
                "Run training and export to ONNX first, or update "
                "ARGUS_MODEL_PATH in settings.py."
            )

        if model_path.stat().st_size == 0:
            raise ModelContractError(
                f"Argus model file is empty: {model_path}."
            )

        _model_instance = ArgusModel(model_path)

    return _model_instance
