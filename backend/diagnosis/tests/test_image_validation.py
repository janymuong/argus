from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from PIL import Image

from diagnosis.schema import _read_valid_screening_image


def make_image_bytes(image_format="JPEG", size=(128, 128), frames=1):
    output = BytesIO()

    images = [
        Image.new(
            "RGB",
            size,
            color=(120 + i * 40, 80, 40),
        )
        for i in range(frames)
    ]

    if frames > 1:
        images[0].save(
            output,
            format=image_format,
            save_all=True,
            append_images=images[1:],
            duration=100,
            loop=0,
        )
    else:
        images[0].save(output, format=image_format)

    return output.getvalue()


class ScreeningImageValidationTests(SimpleTestCase):
    def upload(self, content, name="fundus.jpg", content_type="image/jpeg"):
        return SimpleUploadedFile(name, content, content_type=content_type)

    def test_accepts_jpeg_png_and_webp(self):
        for image_format, content_type, extension in (
            ("JPEG", "image/jpeg", "jpg"),
            ("PNG", "image/png", "png"),
            ("WEBP", "image/webp", "webp"),
        ):
            with self.subTest(image_format=image_format):
                image = _read_valid_screening_image(
                    self.upload(
                        make_image_bytes(image_format),
                        f"fundus.{extension}",
                        content_type,
                    )
                )
                self.assertEqual(image.size, (128, 128))
                self.assertEqual(image.mode, "RGB")

    def test_rejects_empty_upload(self):
        with self.assertRaisesMessage(ValueError, "empty"):
            _read_valid_screening_image(self.upload(b""))

    def test_rejects_corrupt_image(self):
        with self.assertRaisesMessage(ValueError, "valid or safe image"):
            _read_valid_screening_image(self.upload(b"not an image"))

    def test_rejects_unsupported_format(self):
        gif = make_image_bytes("GIF")
        with self.assertRaisesMessage(ValueError, "Unsupported image format"):
            _read_valid_screening_image(self.upload(gif, "fundus.gif", "image/gif"))

    @override_settings(ARGUS_MAX_UPLOAD_BYTES=128)
    def test_rejects_file_over_byte_limit(self):
        content = make_image_bytes("JPEG")
        self.assertGreater(len(content), 128)
        with self.assertRaisesMessage(ValueError, "Image is too large"):
            _read_valid_screening_image(self.upload(content))

    @override_settings(ARGUS_MAX_IMAGE_DIMENSION=100)
    def test_rejects_image_exceeding_dimension_limit(self):
        content = make_image_bytes("JPEG", size=(101, 80))
        with self.assertRaisesMessage(ValueError, "dimensions exceed"):
            _read_valid_screening_image(self.upload(content))

    @override_settings(ARGUS_MAX_IMAGE_DIMENSION=1000, ARGUS_MAX_IMAGE_PIXELS=5000)
    def test_rejects_image_exceeding_total_pixel_limit(self):
        content = make_image_bytes("JPEG", size=(100, 100))
        with self.assertRaisesMessage(ValueError, "resolution is too large"):
            _read_valid_screening_image(self.upload(content))

    def test_rejects_animated_webp(self):
        content = make_image_bytes("WEBP", frames=2)
        with self.assertRaisesMessage(ValueError, "Animated images are not supported"):
            _read_valid_screening_image(
                self.upload(content, "fundus.webp", "image/webp")
            )
