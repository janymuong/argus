# Argus model export verification

This check compares the trained PyTorch checkpoint with the ONNX artifact used by the Django inference service.

## Requirements

- PyTorch
- torchvision
- pandas and scikit-learn (imported by `train.py`)
- ONNX Runtime
- NumPy and Pillow

The Django backend requirements intentionally do not need to include PyTorch or torchvision just to serve predictions.


```bash
python model/verify_export.py
```

The default run uses three deterministic synthetic RGB images. This checks model loading, preprocessing, output contracts, and numerical parity without requiring patient images.

To include representative retinal images, pass their paths:

```bash
python model/verify_export.py --images /path/to/retina-a.jpeg /path/to/retina-b.png
```

The report is written to `model/checkpoints/verification-report.json` by default. A non-zero exit code means verification failed; exit code `2` indicates a setup or execution error.

## What a pass means

A pass means the ONNX model and PyTorch checkpoint produced matching logits/probabilities within the configured tolerances and agreed on the predicted class for every test input.

It does **not** establish diabetic-retinopathy diagnostic accuracy, clinical safety, or generalization. Those require a separate labelled, held-out dataset and evaluation of per-class sensitivity/recall, specificity, confusion matrix, calibration, and subgroup performance.
