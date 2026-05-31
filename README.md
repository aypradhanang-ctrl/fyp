This folder contains the Raspberry Pi live camera streaming code used by the `IAMS` mobile app.

Files:

- `server.py`: WebRTC camera server that exposes `POST /video_feed` on port `5000`.
- `iams-camera.service`: Example `systemd` service file for starting the camera server on Raspberry Pi.
- `requirements.txt`: Python packages needed by the camera server.

Notes:

- The mobile app connects to this service from [App.js](/Users/ayushpradhanang/Documents/AYUSH-PROJECT/mobile-app/App.js:730).
- The `iams-camera.service` file still contains the original Raspberry Pi deployment paths and user name, so those values should be updated on the actual Pi before use.
- I did not move `finalsen.py` or `iams-sensor.service` into this folder because they belong to the older Raspberry Pi plus Arduino sensor-control architecture, not the final `ESP32 + Raspberry Pi camera` architecture.
