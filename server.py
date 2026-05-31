import asyncio
import os

import cv2
from aiohttp import web
from aiortc import RTCPeerConnection, RTCSessionDescription, VideoStreamTrack
from av import VideoFrame
from picamera2 import Picamera2

pcs = set()
CAMERA_TOKEN = os.getenv("CAMERA_TOKEN")

if not CAMERA_TOKEN:
    print("⚠️ CAMERA_TOKEN not set. Camera endpoint will accept requests without auth.")

# Initialize camera globally
try:
    picam2 = Picamera2()
    config = picam2.create_video_configuration(main={"size": (640, 480)})
    picam2.configure(config)
    picam2.start()
    print("📷 Camera initialized successfully")
except Exception as e:
    print("❌ Failed to initialize camera:", e)
    picam2 = None

class PiCameraStreamTrack(VideoStreamTrack):
    def __init__(self):
        super().__init__()

    async def recv(self):
        if picam2 is None:
            raise RuntimeError("Camera not available")

        pts, time_base = await self.next_timestamp()
        frame = picam2.capture_array()
        frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        video_frame = VideoFrame.from_ndarray(frame, format="rgb24")
        video_frame.pts = pts
        video_frame.time_base = time_base
        return video_frame

async def offer(request):
    try:
        if CAMERA_TOKEN and request.headers.get("Authorization") != f"Bearer {CAMERA_TOKEN}":
            raise web.HTTPUnauthorized(text="Invalid camera token.")

        params = await request.json()
        offer = RTCSessionDescription(sdp=params["sdp"], type=params["type"])

        pc = RTCPeerConnection()
        pcs.add(pc)

        if picam2 is None:
            raise RuntimeError("Camera not initialized")

        pc.addTrack(PiCameraStreamTrack())

        await pc.setRemoteDescription(offer)
        answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)

        return web.json_response({
            "sdp": pc.localDescription.sdp,
            "type": pc.localDescription.type
        })

    except web.HTTPException:
        raise
    except Exception as e:
        print("Error in /video_feed:", e)
        return web.Response(text=str(e), status=500)

async def on_shutdown(app):
    coros = [pc.close() for pc in pcs]
    await asyncio.gather(*coros)
    pcs.clear()
    if picam2:
        picam2.stop()
        print("🔻 Camera stopped")

app = web.Application()
app.router.add_post("/video_feed", offer)
app.on_shutdown.append(on_shutdown)

if __name__ == "__main__":
    web.run_app(app, host="0.0.0.0", port=5000)
