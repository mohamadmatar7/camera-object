"use client";

import { useEffect, useRef, useState } from "react";
import { ObjectDetector, FilesetResolver } from "@mediapipe/tasks-vision";

export default function DetectPage() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [fps, setFps] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const lastSentRef = useRef({}); // per-object debounce tracker
  const detectorRef = useRef(null);
  const animationIdRef = useRef(null);
  const timeoutIdRef = useRef(null);

  // ----------------------------------------------------------------------
  // 1. Initialization and Camera Setup (Runs once on load)
  // ----------------------------------------------------------------------
  useEffect(() => {
    let lastFrameTime = performance.now(); // Defined here but mainly used in detectFrame

    // This function handles loading the model and starting the webcam stream.
    async function init() {
      try {
        // ✅ Start webcam
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        // ✅ Load MediaPipe Vision dependencies
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.2/wasm"
        );

        // ✅ Load Object Detector model
        detectorRef.current = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          scoreThreshold: 0.6,
        });

        setIsReady(true);
      } catch (err) {
        console.error("🚨 Initialization failed:", err);
      }
    }

    init();

    // Cleanup function: Ensures timers and animation frames are cleared
    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
    };
  }, []); // Empty dependency array ensures it runs only once

  // ----------------------------------------------------------------------
  // 2. Detection Loop (Runs when isDetecting state changes)
  // ----------------------------------------------------------------------
  useEffect(() => {
    let lastFrameTime = performance.now();

    function detectLoop() {
      // Primary check: Stop the loop if detection is not requested anymore
      if (!videoRef.current || !canvasRef.current || !detectorRef.current || !isDetecting) {
        if (animationIdRef.current) {
          cancelAnimationFrame(animationIdRef.current);
          animationIdRef.current = null;
        }
        return;
      }

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      
      // Set canvas dimensions
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;

      async function detectFrame() {
        if (!detectorRef.current || !isDetecting) return; // Double check if stopped

        const startTimeMs = performance.now();
        // Run detection against the video element
        const results = await detectorRef.current.detectForVideo(videoRef.current, startTimeMs);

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

          // ❌ Skip "person"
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

            // 📡 Fetch request to Node.js/Express server (Raspberry Pi)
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

        // 🟢 Continuation condition: Request the next frame only if still detecting
        if (isDetecting) {
            animationIdRef.current = requestAnimationFrame(detectFrame);
        } else {
             // Clear the canvas when detection stops
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }

      detectFrame();
    }

    // Start the detection loop if state is true
    if (isDetecting) {
      detectLoop();
    }

    // Cleanup function for this specific effect
    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
        animationIdRef.current = null;
      }
    };
  }, [isDetecting]); // Reruns when isDetecting changes

  // ----------------------------------------------------------------------
  // 3. Button Handler (Start/Stop Logic)
  // ----------------------------------------------------------------------
  const handleStartDetection = () => {
    if (!isReady || isDetecting) return;

    setFps(0);
    setIsDetecting(true); // Start detection loop

    // Auto-stop after 10 seconds
    timeoutIdRef.current = setTimeout(() => {
      setIsDetecting(false); // Stop detection loop
      console.log("🛑 Detection stopped after 10 seconds.");
    }, 10000); // 10 seconds
  };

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
        <>
          <p className="mt-3 text-gray-300">
            {isDetecting ? `Detecting... FPS: ${fps}` : "Ready"}
          </p>
          <button
            onClick={handleStartDetection}
            disabled={isDetecting}
            className="mt-4 px-6 py-3 bg-lime-600 hover:bg-lime-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition"
          >
            {isDetecting ? "Detecting (10s)..." : "Start Detection"}
          </button>
        </>
      ) : (
        <p className="mt-3 text-gray-400">Loading model, please wait...</p>
      )}
    </div>
  );
}