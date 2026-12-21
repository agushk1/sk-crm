#!/bin/bash
# OCR для перевірки, що у Viber відкрито правильний чат перед відправкою
DEBIAN_FRONTEND=noninteractive apt-get install -y -q tesseract-ocr tesseract-ocr-ukr >/dev/null && tesseract --version | head -1 && tesseract --list-langs | tail -3
