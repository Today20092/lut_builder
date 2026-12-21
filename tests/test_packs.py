import hashlib
import json
from zipfile import ZipFile

import pytest

from lut_builder.mcp_server import generate, presets
from lut_builder.packs import export_batch


@pytest.mark.parametrize(
    ("media", "folder"), [("sd", "PRIVATE/SONY"), ("cfexpress", "SONY")]
)
def test_camera(tmp_path, media, folder):
    jobs = tmp_path / "jobs.json"
    jobs.write_text(
        json.dumps(
            [
                dict(
                    name="Contrast",
                    profile="sony-slog3",
                    preset="contrast-checker",
                    size=17,
                )
            ]
        )
    )
    output = tmp_path / "camera.zip"
    result = export_batch(jobs, output, "a7s3", media)
    with ZipFile(output) as archive:
        assert json.loads(archive.read("manifest.json")) == result
        assert (
            hashlib.sha256(archive.read(f"{folder}/PRO/LUT/Contrast.cube")).hexdigest()
            == result["files"][0]["sha256"]
        )
        assert b"4.00" in archive.read("README.txt")
    with pytest.raises(ValueError, match="unused"):
        export_batch(jobs, output, "a7s3", media)


def test_camera_rejects_unsupported_grid(tmp_path):
    jobs = tmp_path / "jobs.json"
    jobs.write_text(
        '[{"name":"Wide","profile":"sony-slog3","preset":"dual","size":65}]'
    )
    with pytest.raises(ValueError, match="17 or 33"):
        export_batch(jobs, tmp_path / "bad.zip", "a7s3")
    assert not (tmp_path / "bad.zip").exists()


def test_local_tools(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert "dual" in presets()
    generate("sony-slog3", "dual", "New.cube", 17)
    with pytest.raises(FileExistsError):
        generate("sony-slog3", "dual", "New.cube", 17)
    with pytest.raises(ValueError):
        generate("sony-slog3", "dual", "../Outside.cube", 17)
