#!/usr/bin/env python3
"""Compare Argus PyTorch checkpoint outputs with the deployed ONNX export.

Run from the repository root:
    python model/verify_export.py
    python model/verify_export.py --images image-a.jpeg image-b.png

This is a numerical export-consistency check, not a clinical performance test.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import torch
from PIL import Image, UnidentifiedImageError

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CHECKPOINT_DIR = SCRIPT_DIR / "checkpoints"
DEFAULT_ONNX = CHECKPOINT_DIR / "argus_model.onnx"
DEFAULT_CHECKPOINT = CHECKPOINT_DIR / "argus_model_best.pt"
DEFAULT_REPORT = CHECKPOINT_DIR / "verification-report.json"

# This order is the label mapping used by the training labels (0 through 4)
# and by backend/argus_api/settings.py.
CLASS_NAMES = [
    "No DR",
    "Mild",
    "Moderate",
    "Severe",
    "Proliferative DR",
]
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def preprocess_image(image: Image.Image, image_size: int) -> np.ndarray:
    """Mirror backend/diagnosis/inference.py preprocessing exactly."""
    image = image.convert("RGB").resize(
        (image_size, image_size),
        resample=Image.Resampling.BILINEAR,
    )
    array = np.asarray(image, dtype=np.float32)
    array = array / np.float32(255.0)
    array = (array - MEAN) / STD
    array = array.transpose(2, 0, 1)
    array = np.expand_dims(array, axis=0)
    return np.ascontiguousarray(array, dtype=np.float32)


def make_synthetic_images() -> list[tuple[str, Image.Image]]:
    """Create deterministic non-clinical inputs for reproducible smoke checks."""
    rng = np.random.default_rng(20261216)
    noise = rng.integers(0, 256, size=(320, 320, 3), dtype=np.uint8)

    x = np.linspace(0, 255, 320, dtype=np.uint8)
    y = np.linspace(0, 255, 320, dtype=np.uint8)
    xx, yy = np.meshgrid(x, y)
    gradient = np.stack((xx, yy, ((xx.astype(np.uint16) + yy) // 2).astype(np.uint8)), axis=-1)

    checker = (((np.indices((320, 320)).sum(axis=0) // 20) % 2) * 220 + 18).astype(np.uint8)
    pattern = np.stack((checker, np.flipud(checker), np.fliplr(checker)), axis=-1)

    return [
        ("synthetic-noise", Image.fromarray(noise, mode="RGB")),
        ("synthetic-gradient", Image.fromarray(gradient, mode="RGB")),
        ("synthetic-pattern", Image.fromarray(pattern, mode="RGB")),
    ]


def load_test_images(image_paths: list[str] | None) -> list[tuple[str, Image.Image]]:
    if not image_paths:
        return make_synthetic_images()

    loaded: list[tuple[str, Image.Image]] = []
    for raw_path in image_paths:
        path = Path(raw_path).expanduser().resolve()
        if not path.is_file():
            raise FileNotFoundError(f"Test image does not exist: {path}")
        try:
            with Image.open(path) as source:
                source.load()
                loaded.append((str(path), source.convert("RGB")))
        except (OSError, UnidentifiedImageError) as exc:
            raise ValueError(f"Could not read test image: {path}") from exc
    return loaded


def validate_onnx_contract(session: Any, image_size: int) -> tuple[str, str]:
    inputs = session.get_inputs()
    outputs = session.get_outputs()
    if len(inputs) != 1 or len(outputs) != 1:
        raise RuntimeError(
            f"Expected one ONNX input and output; found {len(inputs)} input(s), "
            f"{len(outputs)} output(s)."
        )

    model_input = inputs[0]
    model_output = outputs[0]
    if model_input.type != "tensor(float)":
        raise RuntimeError(f"ONNX input must be float32, found {model_input.type}.")
    if model_output.type != "tensor(float)":
        raise RuntimeError(f"ONNX output must be float32, found {model_output.type}.")

    input_shape = model_input.shape
    if len(input_shape) != 4 or input_shape[1:] != [3, image_size, image_size]:
        raise RuntimeError(
            f"Unexpected ONNX input shape {input_shape}; expected "
            f"[batch, 3, {image_size}, {image_size}]."
        )
    if isinstance(input_shape[0], int) and input_shape[0] != 1:
        raise RuntimeError(f"ONNX input does not accept batch size one: {input_shape}.")

    output_shape = model_output.shape
    if len(output_shape) != 2 or output_shape[1] != len(CLASS_NAMES):
        raise RuntimeError(
            f"Unexpected ONNX output shape {output_shape}; expected [batch, 5]."
        )
    if isinstance(output_shape[0], int) and output_shape[0] != 1:
        raise RuntimeError(f"ONNX output does not support batch size one: {output_shape}.")

    return model_input.name, model_output.name


def softmax(logits: np.ndarray) -> np.ndarray:
    values = logits.astype(np.float64, copy=False)
    shifted = values - np.max(values, axis=1, keepdims=True)
    exponentials = np.exp(shifted)
    return exponentials / np.sum(exponentials, axis=1, keepdims=True)


def compare_models(
    onnx_path: Path,
    checkpoint_path: Path,
    images: list[tuple[str, Image.Image]],
    atol: float,
    rtol: float,
) -> dict[str, Any]:
    # Imported from the training script so the verifier uses the same model
    # architecture rather than maintaining a second copy of the network.
    sys.path.insert(0, str(SCRIPT_DIR))
    from train import IMG_SIZE, NUM_CLASSES, build_model

    if NUM_CLASSES != len(CLASS_NAMES):
        raise RuntimeError(
            f"Training defines {NUM_CLASSES} classes but the label map has "
            f"{len(CLASS_NAMES)} names."
        )

    if not onnx_path.is_file() or onnx_path.stat().st_size == 0:
        raise FileNotFoundError(f"ONNX model is missing or empty: {onnx_path}")
    if not checkpoint_path.is_file() or checkpoint_path.stat().st_size == 0:
        raise FileNotFoundError(f"PyTorch checkpoint is missing or empty: {checkpoint_path}")

    try:
        import onnxruntime as ort
    except ImportError as exc:
        raise RuntimeError(
            "onnxruntime is required for verification. Install it in the model "
            "environment (the backend environment already uses ONNX Runtime)."
        ) from exc

    # pretrained=False prevents a network download; the checkpoint supplies
    # every learned parameter and the architecture is otherwise identical.
    torch_model = build_model(
        num_classes=NUM_CLASSES,
        freeze_backbone=False,
        pretrained=False,
    )
    state_dict = torch.load(
        checkpoint_path,
        map_location="cpu",
        weights_only=True,
    )
    torch_model.load_state_dict(state_dict, strict=True)
    torch_model.eval()

    session = ort.InferenceSession(
        str(onnx_path),
        providers=["CPUExecutionProvider"],
    )
    input_name, output_name = validate_onnx_contract(session, IMG_SIZE)

    results: list[dict[str, Any]] = []
    overall_pass = True

    for image_name, image in images:
        input_array = preprocess_image(image, IMG_SIZE)
        input_tensor = torch.from_numpy(input_array)

        with torch.inference_mode():
            torch_logits = torch_model(input_tensor).cpu().numpy().astype(np.float64)

        onnx_outputs = session.run([output_name], {input_name: input_array})
        if len(onnx_outputs) != 1:
            raise RuntimeError("ONNX Runtime returned an unexpected output structure.")
        onnx_logits = np.asarray(onnx_outputs[0], dtype=np.float64)

        expected_shape = (1, NUM_CLASSES)
        if torch_logits.shape != expected_shape:
            raise RuntimeError(
                f"PyTorch output for {image_name} has shape {torch_logits.shape}; "
                f"expected {expected_shape}."
            )
        if onnx_logits.shape != expected_shape:
            raise RuntimeError(
                f"ONNX output for {image_name} has shape {onnx_logits.shape}; "
                f"expected {expected_shape}."
            )
        if not np.all(np.isfinite(torch_logits)) or not np.all(np.isfinite(onnx_logits)):
            raise RuntimeError(f"Non-finite logits returned for {image_name}.")

        torch_probs = softmax(torch_logits)
        onnx_probs = softmax(onnx_logits)
        torch_index = int(np.argmax(torch_probs[0]))
        onnx_index = int(np.argmax(onnx_probs[0]))
        logits_close = bool(np.allclose(torch_logits, onnx_logits, atol=atol, rtol=rtol))
        probabilities_close = bool(np.allclose(torch_probs, onnx_probs, atol=atol, rtol=rtol))
        class_agrees = torch_index == onnx_index
        passed = logits_close and probabilities_close and class_agrees
        overall_pass = overall_pass and passed

        results.append(
            {
                "image": image_name,
                "passed": passed,
                "pytorch_prediction": CLASS_NAMES[torch_index],
                "onnx_prediction": CLASS_NAMES[onnx_index],
                "predicted_class_agrees": class_agrees,
                "logits_within_tolerance": logits_close,
                "probabilities_within_tolerance": probabilities_close,
                "max_absolute_logit_difference": float(np.max(np.abs(torch_logits - onnx_logits))),
                "max_absolute_probability_difference": float(np.max(np.abs(torch_probs - onnx_probs))),
                "pytorch_probabilities": {
                    name: float(value)
                    for name, value in zip(CLASS_NAMES, torch_probs[0])
                },
                "onnx_probabilities": {
                    name: float(value)
                    for name, value in zip(CLASS_NAMES, onnx_probs[0])
                },
            }
        )

    return {
        "passed": overall_pass,
        "class_names_in_index_order": CLASS_NAMES,
        "image_size": IMG_SIZE,
        "num_classes": NUM_CLASSES,
        "atol": atol,
        "rtol": rtol,
        "onnx_sha256": sha256_file(onnx_path),
        "checkpoint_sha256": sha256_file(checkpoint_path),
        "onnxruntime_version": ort.__version__,
        "pytorch_version": torch.__version__,
        "images_checked": len(results),
        "results": results,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--onnx", type=Path, default=DEFAULT_ONNX, help="ONNX model path")
    parser.add_argument("--checkpoint", type=Path, default=DEFAULT_CHECKPOINT, help="PyTorch state-dict path")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="JSON report output path")
    parser.add_argument("--images", nargs="+", help="Optional real image paths; defaults to synthetic test images")
    parser.add_argument("--atol", type=float, default=1e-4, help="Absolute tolerance for logits/probabilities")
    parser.add_argument("--rtol", type=float, default=1e-4, help="Relative tolerance for logits/probabilities")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    report: dict[str, Any] = {
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "onnx_path": str(args.onnx.resolve()),
        "checkpoint_path": str(args.checkpoint.resolve()),
        "status": "error",
    }

    try:
        if args.atol < 0 or args.rtol < 0:
            raise ValueError("--atol and --rtol must be non-negative.")
        images = load_test_images(args.images)
        comparison = compare_models(
            args.onnx.resolve(),
            args.checkpoint.resolve(),
            images,
            args.atol,
            args.rtol,
        )
        report.update(comparison)
        report["status"] = "passed" if comparison["passed"] else "failed"
        exit_code = 0 if comparison["passed"] else 1
    except Exception as exc:  # write a diagnostic report for setup and runtime errors
        report["error"] = f"{type(exc).__name__}: {exc}"
        report["traceback"] = traceback.format_exc()
        exit_code = 2

    args.report = args.report.expanduser().resolve()
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"\nVerification report: {args.report}")
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
