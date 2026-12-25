# Ashwa Racing DAQ

Ashwa DAQ shows live car telemetry in a browser on the laptop running the app. It can record sessions to CSV, replay saved logs, and share the dashboard with other devices on the same network.

## Get the app

Open the **Releases** section of this repository and download `AshwaDAQ-Windows-x64-v0.1.0.zip`. Unzip it, then double-click `AshwaDAQ.exe`. Windows may ask you to allow network access the first time; allow it on your private network so the car and other team devices can connect.

The dashboard opens on the laptop. Use **Join / QR** in the top bar to get a link or QR code for phones and other laptops. Keep the app running while the team is using the dashboard.

## Run from source

The app uses Python's standard library and needs no runtime packages.

1. Install Python 3.10 or newer on Windows.
2. Download or clone this repository.
3. Double-click `AshwaDAQ.pyw`.

To run it in a terminal instead, open PowerShell in the project folder and run:

```powershell
python listen_dash.py
```

## Connect the car

The laptop listens for JSON telemetry over UDP port **5555**. Put the laptop and the car's Raspberry Pi on the same Wi-Fi network, and configure the Pi to send its telemetry packets to the laptop. The dashboard shows **Waiting for Pi** until packets arrive. Windows Firewall may need to allow AshwaDAQ on the private network.

The dashboard serves pages over HTTP port **80**. If that port is already in use, it falls back to **8080**. Pi log downloads use HTTP port **5556**, and Pi dash commands use UDP port **5557**.

## Record and review a run

- Select **Record** to start a CSV recording; select **Stop** to finish and save it.
- Recording files are saved in `telemetry_logs` beside the app.
- **Open Log** loads a saved CSV for playback. Use the playback bar to play, pause, change speed, or return to the live view.
- **Test** shows a simulated preview when the car is not connected. It does not represent real vehicle data.
- **Pi Logs** lists recordings available on the Raspberry Pi, when it is reachable.

The app also starts a one-time automatic recording when RPM rises above 1,000. Stop it from the dashboard when the run is over.

## Build the Windows download

To create the same standalone Windows executable locally:

```powershell
python -m pip install -r requirements-build.txt
.\scripts\build_exe.bat
```

The executable is written to `dist/AshwaDAQ.exe`. The GitHub Actions workflow uses the same build configuration and attaches a ready-to-unzip archive to the `v0.1.0` release.

## Project layout

- `src/ashwa_daq/` contains the Python application and its telemetry, log, and network modules.
- `assets/web/` contains the dashboard page, styles, and browser code.
- `assets/brand/` contains the team logo, car image, and app icons.
- `scripts/` contains the local Windows build command.
- `packaging/` contains the single PyInstaller build configuration used locally and by GitHub Actions.

## Notes

- The dashboard and its recordings stay on the host laptop unless you share or copy them.
- Only use Pi controls while the car is in a safe state; commands are sent to the configured or detected Pi.
- Version: **0.1.0**.
