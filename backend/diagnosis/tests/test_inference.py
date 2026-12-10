
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from django.test import SimpleTestCase, override_settings
from PIL import Image

from diagnosis.inference import (
    ArgusModel,
    ModelContractError,
    get_model,
)


CLASS_NAMES = [
    "No DR",
    "Mild",
    "Moderate",
    "Severe",
    "Proliferative DR",
]


class FakeONNXSession:
    """Small ONNX Runtime substitute for inference unit tests."""

    def __init__(
        self,
        logits=None,
        input_shape=None,
        output_shape=None,
        input_type="tensor(float)",
        output_type="tensor(float)",
        input_count=1,
        output_count=1,
    ):
        self.logits = np.asarray(
            logits if logits is not None else [
                [0.0, 1.0, 4.0, 2.0, -1.0]
            ],
            dtype=np.float32,
        )

        self.input_shape = (
            input_shape or ["batch", 3, 224, 224]
        )

        self.output_shape = (
            output_shape or ["batch", 5]
        )

        self.input_type = input_type
        self.output_type = output_type
        self.input_count = input_count
        self.output_count = output_count

        self.received_feed = None
        self.received_output_names = None

    def get_inputs(self):
        return [
            SimpleNamespace(
                name=f"input_{index}",
                type=self.input_type,
                shape=self.input_shape,
            )
            for index in range(self.input_count)
        ]

    def get_outputs(self):
        return [
            SimpleNamespace(
                name=f"output_{index}",
                type=self.output_type,
                shape=self.output_shape,
            )
            for index in range(self.output_count)
        ]

    def run(self, output_names, feed):
        self.received_output_names = output_names
        self.received_feed = feed

        return [self.logits]


@override_settings(
    ARGUS_CLASS_NAMES=CLASS_NAMES,
    ARGUS_IMG_SIZE=224,
)
class ArgusModelInferenceTests(SimpleTestCase):

    def create_model(self, session):
        with patch(
            "diagnosis.inference.ort.InferenceSession",
            return_value=session,
        ):
            return ArgusModel("fake-argus-model.onnx")

    def create_image(self):
        return Image.new(
            "RGB",
            (320, 240),
            color=(120, 150, 180),
        )

    def test_model_initializes_with_valid_contract(self):
        session = FakeONNXSession()

        model = self.create_model(session)

        self.assertEqual(model.input_name, "input_0")
        self.assertEqual(model.output_name, "output_0")
        self.assertEqual(model.class_names, tuple(CLASS_NAMES))
        self.assertEqual(model.img_size, 224)

    def test_rejects_empty_class_names(self):
        with override_settings(ARGUS_CLASS_NAMES=[]):
            with self.assertRaises(ModelContractError):
                self.create_model(FakeONNXSession())

    def test_rejects_wrong_class_count(self):
        with override_settings(
            ARGUS_CLASS_NAMES=["No DR", "Mild", "Moderate"]
        ):
            with self.assertRaises(ModelContractError):
                self.create_model(FakeONNXSession())

    def test_rejects_duplicate_class_names(self):
        with override_settings(
            ARGUS_CLASS_NAMES=[
                "No DR",
                "Mild",
                "Moderate",
                "Severe",
                "Severe",
            ]
        ):
            with self.assertRaises(ModelContractError):
                self.create_model(FakeONNXSession())

    def test_rejects_invalid_image_size(self):
        with override_settings(ARGUS_IMG_SIZE=0):
            with self.assertRaises(ModelContractError):
                self.create_model(FakeONNXSession())

    def test_rejects_multiple_model_inputs(self):
        session = FakeONNXSession(input_count=2)

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_multiple_model_outputs(self):
        session = FakeONNXSession(output_count=2)

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_non_float_input(self):
        session = FakeONNXSession(
            input_type="tensor(double)"
        )

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_non_float_output(self):
        session = FakeONNXSession(
            output_type="tensor(double)"
        )

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_invalid_input_dimensions(self):
        session = FakeONNXSession(
            input_shape=["batch", 3, 256, 256]
        )

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_invalid_input_rank(self):
        session = FakeONNXSession(
            input_shape=["batch", 224, 224]
        )

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_rejects_wrong_output_class_count(self):
        session = FakeONNXSession(
            output_shape=["batch", 4]
        )

        with self.assertRaises(ModelContractError):
            self.create_model(session)

    def test_preprocessing_produces_expected_tensor(self):
        model = self.create_model(FakeONNXSession())

        tensor = model._preprocess(self.create_image())

        self.assertEqual(
            tensor.shape,
            (1, 3, 224, 224),
        )

        self.assertEqual(tensor.dtype, np.float32)
        self.assertTrue(tensor.flags["C_CONTIGUOUS"])
        self.assertTrue(np.all(np.isfinite(tensor)))

    def test_preprocessing_converts_grayscale_to_rgb(self):
        model = self.create_model(FakeONNXSession())

        grayscale = Image.new(
            "L",
            (100, 100),
            color=128,
        )

        tensor = model._preprocess(grayscale)

        self.assertEqual(
            tensor.shape,
            (1, 3, 224, 224),
        )

    def test_preprocessing_rejects_non_pil_input(self):
        model = self.create_model(FakeONNXSession())

        with self.assertRaises(TypeError):
            model._preprocess("not an image")

    def test_prediction_returns_expected_structure(self):
        session = FakeONNXSession(
            logits=[[0.0, 1.0, 4.0, 2.0, -1.0]]
        )

        model = self.create_model(session)

        result = model.predict(self.create_image())

        self.assertEqual(
            set(result.keys()),
            {
                "predicted_class",
                "predicted_index",
                "confidence",
                "all_probabilities",
            },
        )

        self.assertEqual(result["predicted_class"], "Moderate")
        self.assertEqual(result["predicted_index"], 2)

        self.assertAlmostEqual(
            sum(result["all_probabilities"].values()),
            1.0,
            places=6,
        )

        self.assertAlmostEqual(
            result["confidence"],
            result["all_probabilities"]["Moderate"],
            places=7,
        )

        self.assertEqual(
            list(result["all_probabilities"].keys()),
            CLASS_NAMES,
        )

    def test_prediction_uses_expected_input_and_output_names(self):
        session = FakeONNXSession()

        model = self.create_model(session)
        model.predict(self.create_image())

        self.assertEqual(
            session.received_output_names,
            ["output_0"],
        )

        self.assertEqual(
            list(session.received_feed.keys()),
            ["input_0"],
        )

        self.assertEqual(
            session.received_feed["input_0"].shape,
            (1, 3, 224, 224),
        )

    def test_rejects_wrong_runtime_output_shape(self):
        session = FakeONNXSession(
            logits=[[0.0, 1.0, 2.0, 3.0]]
        )

        model = self.create_model(session)

        with self.assertRaises(ModelContractError):
            model.predict(self.create_image())

    def test_rejects_nan_logits(self):
        session = FakeONNXSession(
            logits=[[0.0, 1.0, np.nan, 2.0, 3.0]]
        )

        model = self.create_model(session)

        with self.assertRaises(ModelContractError):
            model.predict(self.create_image())

    def test_rejects_infinite_logits(self):
        session = FakeONNXSession(
            logits=[[0.0, 1.0, np.inf, 2.0, 3.0]]
        )

        model = self.create_model(session)

        with self.assertRaises(ModelContractError):
            model.predict(self.create_image())

    def test_rejects_unexpected_output_structure(self):
        session = FakeONNXSession()

        model = self.create_model(session)

        with patch.object(
            session,
            "run",
            return_value=[],
        ):
            with self.assertRaises(ModelContractError):
                model.predict(self.create_image())


class GetModelTests(SimpleTestCase):

    def setUp(self):
        from diagnosis import inference

        self.original_model_instance = inference._model_instance
        inference._model_instance = None

    def tearDown(self):
        from diagnosis import inference

        inference._model_instance = self.original_model_instance

    @override_settings(ARGUS_MODEL_PATH=Path("/missing/argus.onnx"))
    def test_missing_model_file_raises_error(self):
        with self.assertRaises(FileNotFoundError):
            get_model()

    @patch("diagnosis.inference.ArgusModel")
    @patch("diagnosis.inference.Path.is_file", return_value=True)
    @patch("diagnosis.inference.Path.stat")
    def test_model_is_loaded_once(
        self,
        stat_mock,
        is_file_mock,
        model_mock,
    ):
        stat_mock.return_value.st_size = 100

        first = get_model()
        second = get_model()

        self.assertIs(first, second)
        model_mock.assert_called_once()

    @patch("diagnosis.inference.Path.is_file", return_value=True)
    @patch("diagnosis.inference.Path.stat")
    def test_empty_model_file_is_rejected(
        self,
        stat_mock,
        is_file_mock,
    ):
        stat_mock.return_value.st_size = 0

        with self.assertRaises(ModelContractError):
            get_model()
