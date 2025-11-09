"use client";

import { useEffect, useRef, useState } from "react";
import { ObjectDetector, FilesetResolver } from "@mediapipe/tasks-vision";

export default function DetectPage() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [fps, setFps] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const lastSentRef = useRef({}); // per-object debounce tracker

  useEffect(() => {
    let detector = null;
    let lastFrameTime = performance.now();

    async function init() {
      try {
        // ✅ Start webcam
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        // ✅ Load MediaPipe Vision
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.2/wasm"
        );

        // ✅ Load Object Detector model
        detector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          scoreThreshold: 0.5,
        });

        setIsReady(true);
        detectLoop(detector);
      } catch (err) {
        console.error("🚨 Initialization failed:", err);
      }
    }

    async function detectLoop(detector) {
      if (!videoRef.current || !canvasRef.current) return;

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;

      async function detectFrame() {
        if (!detector) return;

        const startTimeMs = performance.now();
        const results = await detector.detectForVideo(videoRef.current, startTimeMs);

        // ✅ FPS calculation
        const delta = startTimeMs - lastFrameTime;
        setFps(Math.round(1000 / delta));
        lastFrameTime = startTimeMs;

        // ✅ Draw video + detections
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);

        for (const det of results.detections) {
          const { originX, originY, width, height } = det.boundingBox;
          const { categoryName, score } = det.categories[0];

          // ❌ Skip “person” — only detect real objects
          if (categoryName.toLowerCase() === "person") continue;

          // 🎨 Draw box for visible feedback
          ctx.strokeStyle = "lime";
          ctx.lineWidth = 3;
          ctx.strokeRect(originX, originY, width, height);
          ctx.fillStyle = "lime";
          ctx.font = "16px sans-serif";
          ctx.fillText(
            `${categoryName} (${Math.round(score * 100)}%)`,
            originX,
            originY - 5
          );

          // 🔔 Send event per object type (debounced per 5s)
          const now = Date.now();
          const lastSent = lastSentRef.current[categoryName] || 0;
          if (score > 0.5 && now - lastSent > 5000) {
            lastSentRef.current[categoryName] = now;
            console.log(`📤 Object detected: ${categoryName} (${score})`);

            try {
              fetch("/api/detection", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ object: categoryName, score }),
              });
            } catch (err) {
              console.warn("Failed to send detection:", err);
            }
          }
        }

        requestAnimationFrame(detectFrame);
      }

      detectFrame();
    }

    init();
  }, []);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-black text-white">
      <h1 className="text-2xl font-semibold mb-4">
        🎯 Real-Time Object Detection (Objects Only)
      </h1>
      <video ref={videoRef} className="hidden" autoPlay playsInline />
      <canvas
        ref={canvasRef}
        className="w-full max-w-3xl rounded-xl border border-gray-700"
      />
      {isReady ? (
        <p className="mt-3 text-gray-300">Running — FPS: {fps}</p>
      ) : (
        <p className="mt-3 text-gray-400">Loading model, please wait...</p>
      )}
    </div>
  );
}