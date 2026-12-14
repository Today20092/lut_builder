import http.client
import json
import re
import threading
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np
import pytest

from lut_builder.setup import LutSetup, map_exposure
from lut_builder.web import create_server, safe_output_name


@pytest.mark.parametrize(
    "name,expected",
    [
        ("look v1.2", "look_v1_2.cube"),
        ("look v1.2.CUBE", "look_v1_2.cube"),
        ("../folder\\look.cube", "look.cube"),
        (".cube", "lut.cube"),
    ],
)
def test_output_name_strips_only_the_cube_extension(name, expected):
    assert safe_output_name(name) == expected


def test_only_loopback_hosts_reach_the_workspace():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_port

    def status(host, path, method="GET"):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            headers = {"X-LUT-Builder-Token": token, "Content-Type": "application/json"}
            connection.putrequest(method, path, skip_host=True)
            if host is not None:
                connection.putheader("Host", host)
            for item in headers.items():
                connection.putheader(*item)
            connection.putheader("Content-Length", "0" if method == "GET" else "2")
            connection.endheaders(None if method == "GET" else b"{}")
            response = connection.getresponse()
            return response.status, token in response.read().decode()
        finally:
            connection.close()

    try:
        for host in (f"127.0.0.1:{port}", f"localhost:{port}", f"LOCALHOST:{port}"):
            assert status(host, "/") == (200, True)
            assert status(host, "/preview", "POST")[0] == 200
        for host in (
            None,
            "",
            "127.0.0.1",
            f"127.0.0.1:{port + 1}",
            f"attacker.example:{port}",
            f"127.0.0.1.attacker.example:{port}",
        ):
            assert status(host, "/") == (403, False)
            assert status(host, "/preview", "POST")[0] == 403
            assert status(host, "/video/start", "POST")[0] == 403
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_restart_reuses_origin_and_rejects_occupied_port(monkeypatch):
    from lut_builder import web

    server, url, token = create_server(port=0)
    port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with _request(url) as response:
            assert token in response.read().decode()
        monkeypatch.setattr(web, "WORKSPACE_PORT", port)
        with pytest.raises(SystemExit, match="Close the other workspace"):
            web.launch_workspace()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)

    restarted, restarted_url, new_token = create_server(port=port)
    thread = threading.Thread(target=restarted.serve_forever, daemon=True)
    thread.start()
    try:
        assert restarted_url == url
        assert new_token != token
        with _request(restarted_url) as response:
            assert new_token in response.read().decode()
    finally:
        restarted.shutdown()
        restarted.server_close()
        thread.join(timeout=5)


def _request(url, *, token=None, payload=None, content_type="application/json"):
    data = None if payload is None else json.dumps(payload).encode()
    headers = {}
    if token:
        headers["X-LUT-Builder-Token"] = token
    if content_type:
        headers["Content-Type"] = content_type
    return urlopen(Request(url, data=data, headers=headers), timeout=30)


def test_imported_lut_large_portable_setup_preview_and_download():
    import hashlib

    cube = "LUT_3D_SIZE 33\n" + "\n".join(
        f"{r / 32:.7f} {g / 32:.7f} {b / 32:.7f}"
        for b in range(33)
        for g in range(33)
        for r in range(33)
    )
    assert len(cube) > 1_000_000
    config = {
        "version": 3,
        "profile": "Panasonic V-Log",
        "target": "Rec.709",
        "cube_size": 17,
        "bands": [],
        "monochrome": False,
        "ire_basis": "camera",
        "imported_lut": dict(
            version=1,
            name="identity.cube",
            cube=cube,
            source_profile="Panasonic V-Log",
            output_gamut="Rec.709",
            output_transfer="gamma2.2",
            output_range="full",
            sha256=hashlib.sha256(cube.encode()).hexdigest(),
        ),
    }
    server, url, token = create_server(port=0)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with _request(url + "preview", token=token, payload=config) as response:
            restored = json.load(response)["setup"]
        assert restored["imported_lut"] == config["imported_lut"]
        with _request(url + "generate", token=token, payload=config) as response:
            exported = response.read().decode()
        assert "gamma2.2" in exported
        rows = [line for line in exported.splitlines() if re.match(r"^[-+.0-9]", line)]
        assert len(rows) == 17**3
        assert list(map(float, rows[8 + 16 * 17 + 4 * 17**2].split())) == [0.5, 1, 0.25]
        broken = {
            **config,
            "imported_lut": {**config["imported_lut"], "sha256": "0" * 64},
        }
        with pytest.raises(HTTPError) as failure:
            _request(url + "generate", token=token, payload=broken)
        assert "identity" in failure.value.read().decode()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_local_bootstrap_and_default_lut_generation():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        assert server.server_address[0] == "127.0.0.1"

        with _request(url) as response:
            page = response.read().decode()
        assert token in page
        assert "Sony S-Log3" in page
        assert "Rec.709" in page
        assert '"cube_size": 65' in page
        assert '"stop": 0.0' in page
        assert '"width": 0.3' in page
        assert '"monochrome": true' in page
        assert '"legal_range": false' in page
        asset_paths = re.findall(r'(?:src|href)="(/assets/[^"]+)"', page)
        assert asset_paths
        assets = ""
        for path in asset_paths:
            with _request(url.rstrip("/") + path) as response:
                assets += response.read().decode(errors="ignore")
        assert "prefers-color-scheme:dark" in assets
        assert "data-slot" in assets
        assert "Stops" in assets
        assert "Monochrome" in assets
        assert "Full range" in assets

        for path, expected in (
            ("docs/", "Understand your exposure colors"),
            ("docs/signal-limits/", "How are these limits calculated?"),
            ("docs/pagefind/pagefind.js", "pagefind"),
        ):
            with _request(url + path) as response:
                assert expected in response.read().decode()
        for path in ("favicon.svg", "favicon.ico", "apple-touch-icon.png"):
            with _request(url + path) as response:
                assert response.headers["Content-Type"].startswith("image/")
        for path in ("docs/missing/", "docs/%2e%2e/%2e%2e/web.py"):
            with pytest.raises(HTTPError) as error:
                _request(url + path)
            assert error.value.code == 404

        for request in (
            Request(url + "generate", data=b"{}", method="POST"),
            Request(
                url + "generate",
                data=b"{}",
                headers={"Content-Type": "application/json"},
                method="POST",
            ),
        ):
            try:
                urlopen(request, timeout=5)
            except HTTPError as error:
                assert error.code in {403, 415}
            else:
                raise AssertionError("untrusted mutation request was accepted")

        with _request(
            url + "generate",
            token=token,
            payload={"output": "../unsafe name.exe"},
        ) as response:
            cube = response.read().decode()
            disposition = response.headers["Content-Disposition"]

        assert 'filename="unsafe_name_exe.cube"' in disposition
        assert "LUT_3D_SIZE 65" in cube
        assert cube.count("\n") > 65**3
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_preview_and_generation_accept_complete_version_1_setup():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    config = {
        "version": 1,
        "profile": "Sony S-Log3",
        "target": "Rec.709",
        "cube_size": 17,
        "bands": [
            {"stop": -1, "width": 0.6, "color": "#ef4444"},
            {"stop": 0, "width": 0.6, "color": "#22c55e"},
        ],
        "band_mode": "stops",
        "fill_mode": False,
        "low_signal_warning": True,
        "low_signal_hex": "#6b21a8",
        "high_signal_warning": True,
        "high_signal_hex": "#dc2626",
        "monochrome": True,
        "legal_range": True,
        "output": "../complete setup.exe",
    }

    try:
        with _request(url + "preview", token=token, payload=config) as response:
            preview = json.load(response)

        values = np.asarray(preview["values"])
        expected = map_exposure(
            values,
            LutSetup.from_config(config),
            width_buffer=preview["width_buffer"],
        )
        assert preview["colors"] == [color or "#3f3f46" for color in expected]
        assert [item["kind"] for item in preview["legend"]] == [
            "low",
            "band",
            "band",
            "high",
        ]

        with _request(url + "generate", token=token, payload=config) as response:
            cube = response.read().decode()
            disposition = response.headers["Content-Disposition"]

        assert 'filename="complete_setup_exe.cube"' in disposition
        assert "LUT_3D_SIZE 17" in cube
        assert cube.count("\n") > 17**3
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_saved_palette_band_colors_survive_reload_and_change_generated_cube():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    config = {
        "version": 1,
        "profile": "Sony S-Log3",
        "target": "Rec.709",
        "cube_size": 17,
        "bands": [
            {"stop": -2, "width": 0.3, "color": "#000000"},
            {"stop": 2, "width": 0.7, "color": "#ffffff"},
        ],
        "low_signal_warning": False,
        "high_signal_warning": False,
    }
    try:
        reloaded = LutSetup.from_config(json.loads(json.dumps(config))).to_config()
        assert reloaded["bands"] == config["bands"]
        with _request(url + "preview", token=token, payload=reloaded) as response:
            assert json.load(response)["setup"]["bands"] == config["bands"]
        with _request(url + "generate", token=token, payload=reloaded) as response:
            original_cube = response.read().decode()
        reloaded["bands"][0]["color"] = "#ffffff"
        reloaded["bands"][1]["color"] = "#000000"
        with _request(url + "generate", token=token, payload=reloaded) as response:
            changed_cube = response.read().decode()
        original_rows = [
            line for line in original_cube.splitlines() if re.match(r"^[0-9.-]+ ", line)
        ]
        changed_rows = [
            line for line in changed_cube.splitlines() if re.match(r"^[0-9.-]+ ", line)
        ]
        assert len(original_rows) == len(changed_rows) == 17**3
        assert original_rows != changed_rows
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_invalid_preview_is_actionable_and_does_not_poison_next_request():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        try:
            _request(
                url + "preview",
                token=token,
                payload={"version": 1, "profile": "Not a camera", "target": "Rec.709"},
            )
        except HTTPError as error:
            assert error.code == 400
            assert "unknown profile" in json.load(error)["error"]
        else:
            raise AssertionError("invalid preview was accepted")

        with _request(
            url + "preview",
            token=token,
            payload={
                "version": 1,
                "profile": "Sony S-Log3",
                "target": "Rec.709",
            },
        ) as response:
            assert json.load(response)["values"]
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def test_preview_accepts_legacy_version_1_warning_names():
    server, url, token = create_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        with _request(
            url + "preview",
            token=token,
            payload={
                "version": 1,
                "profile": "Sony S-Log3",
                "target": "Rec.709",
                "black_clip": True,
                "black_hex": "#123456",
                "white_clip": True,
                "white_hex": "#abcdef",
            },
        ) as response:
            setup = json.load(response)["setup"]

        assert setup["low_signal_warning"] is True
        assert setup["low_signal_hex"] == "#123456"
        assert setup["high_signal_warning"] is True
        assert setup["high_signal_hex"] == "#abcdef"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
