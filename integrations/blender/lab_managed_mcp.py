"""Own an isolated bpy process for the lifetime of one official MCP session."""

import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time


def stop(process):
    if process is not None and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


def main():
    root = Path(__file__).resolve().parents[2]
    stack = root / '.local/forge-blender-stack'
    python = stack / 'bpy-env/bin/python'
    official = stack / 'upstream/blender-lab-mcp/mcp/.venv/bin/blender-mcp'
    if not python.is_file() or not official.is_file():
        raise RuntimeError('The local bpy runtime or official Blender Lab MCP is missing.')
    # Let the OS choose an unused loopback port. A collision during startup is
    # detected through the owned process, rather than attaching to another app.
    with socket.socket() as reservation:
        reservation.bind(('127.0.0.1', 0))
        port = reservation.getsockname()[1]
    engine = None
    client = None

    def interrupted(_signum, _frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    try:
        with tempfile.TemporaryDirectory(prefix='forge-mcp-session-', dir=stack) as run:
            with (Path(run) / 'blender.log').open('w') as log:
                engine = subprocess.Popen([str(python), str(root / 'integrations/blender/lab_bpy_server.py'), '--port', str(port)], stdin=subprocess.DEVNULL, stdout=log, stderr=log)
                ready = False
                for _ in range(100):
                    if engine.poll() is not None:
                        raise RuntimeError(f'Isolated Blender exited with code {engine.returncode}.')
                    try:
                        with socket.create_connection(('127.0.0.1', port), timeout=0.1):
                            ready = True
                            break
                    except OSError:
                        time.sleep(0.25)
                if not ready:
                    raise RuntimeError('The isolated official Blender Lab bridge did not start.')
                environment = {**os.environ, 'BLENDER_MCP_HOST':'127.0.0.1', 'BLENDER_MCP_PORT':str(port)}
                client = subprocess.Popen([str(official.parent / 'python'), str(root / 'integrations/blender/lab_stdio.py')], env=environment)
                return client.wait()
    finally:
        stop(client)
        stop(engine)


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130)
    except Exception as error:
        print(f'FORGE Blender MCP: {error}', file=sys.stderr)
        raise SystemExit(1)
