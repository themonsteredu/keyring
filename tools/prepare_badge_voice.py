"""Prepare the pinned, same-origin files for reading custom E01 dialogue offline."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from io import BytesIO
from pathlib import Path
import tarfile
import time
from urllib.request import Request, urlopen

DEST = Path(__file__).resolve().parents[1] / "web/badge/clear-voice-v1"
MODEL = "https://huggingface.co/askurios8/supertonic-3-int8/resolve/95618f5d61cef4923c3b802a332fd603723718f7"
GRAPHS = {
    "duration_predictor.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
    "text_encoder.onnx": "998c7a1445f3ef123f6516acd0fbaf9e9a73287f397612786db4cf4aeb1cb462",
    "vector_estimator.onnx": "073575704bf0b6ca0714eb6509029f324b794d5bd6dbdb27dccbbc5939abc167",
    "vocoder.onnx": "ab337d1a10ed54c24cb42e0ea9be3733603149517fa0a8f54d07ef816cb766df",
}
METADATA = {
    "onnx/tts.json": "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09",
    "onnx/unicode_indexer.json": "9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f",
    "voice_styles/F2.json": "7c722c6a72707b1a77f035d67f0d1351ba187738e06f7683e8c72b1df3477fc6",
}
ORT = "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.23.2.tgz"
RUNTIME = {
    "ort.wasm.min.mjs": "69751720f611e37d1ce2fa3c6ebaa80f949014752636c5f8887a63d40feadcc7",
    "ort-wasm-simd-threaded.mjs": "90a557d15c02bac4504d95b67f431d8594635ed2a0a62a7f2cd83d090ff91d3e",
    "ort-wasm-simd-threaded.wasm": "45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15",
}


def present(name, digest):
    path = DEST / name
    return path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest


def fetch(url, digest):
    for attempt in range(3):
        try:
            request = Request(url, headers={"User-Agent": "keyring-studio-build/1"})
            with urlopen(request, timeout=100) as response:
                data = response.read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError("Checksum mismatch: " + url)
            return data
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def model_file(item):
    relative, digest = item
    name = relative.rsplit("/", 1)[-1]
    if not present(name, digest):
        (DEST / name).write_bytes(fetch(f"{MODEL}/{relative}?download=true", digest))


def prepare():
    DEST.mkdir(exist_ok=True, parents=True)
    files = {f"variants/mixed-fast/onnx/{name}": digest for name, digest in GRAPHS.items()}
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(model_file, (files | METADATA).items()))
    if not all(present(name, digest) for name, digest in RUNTIME.items()):
        archive = fetch(ORT, "0b8707d7efab9a2bea63564d66cad79e897cfd0bd627e5ae000488ffc1c45c7d")
        with tarfile.open(fileobj=BytesIO(archive), mode="r:gz") as source:
            for name, digest in RUNTIME.items():
                data = source.extractfile("package/dist/" + name).read()
                if hashlib.sha256(data).hexdigest() != digest:
                    raise ValueError("Checksum mismatch: " + name)
                (DEST / name).write_bytes(data)
    print("Korean E01 voice ready.")


if __name__ == "__main__":
    prepare()
