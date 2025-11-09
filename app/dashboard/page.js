"use client";

import { useEffect, useState } from "react";
import Pusher from "pusher-js";

// ✅ Function to generate or reuse a color per object name
function getColor(name) {
  // If the color already exists in local cache, return it
  if (!getColor.cache) getColor.cache = {};
  if (getColor.cache[name]) return getColor.cache[name];

  // Generate a deterministic color from the name
  const hue =
    [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  const color = `hsl(${hue}, 80%, 60%)`;
  getColor.cache[name] = color;
  return color;
}

export default function DashboardPage() {
  const [events, setEvents] = useState([]);

  useEffect(() => {
    const pusher = new Pusher(process.env.NEXT_PUBLIC_PUSHER_KEY, {
      cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER || "eu",
      forceTLS: true,
    });

    const channel = pusher.subscribe("object-detection");

    channel.bind("object-found", (data) => {
      console.log("📥 New detection:", data);
      setEvents((prev) => [
        { ...data, time: new Date().toLocaleTimeString() },
        ...prev.slice(0, 50), // keep only recent 50 detections
      ]);
    });

    return () => {
      channel.unbind_all();
      channel.unsubscribe();
      pusher.disconnect();
    };
  }, []);

  return (
    <div className="flex flex-col items-center justify-start min-h-screen bg-zinc-900 text-white p-6">
      <h1 className="text-2xl font-semibold mb-6">
        📡 Live Detection Dashboard
      </h1>

      {events.length === 0 ? (
        <p className="text-gray-400 animate-pulse">
          Waiting for detections...
        </p>
      ) : (
        <div className="w-full max-w-3xl space-y-3">
          {events.map((e, i) => {
            const color = getColor(e.object);
            return (
              <div
                key={i}
                className="p-4 rounded-xl shadow-md transition-all duration-500 opacity-0 animate-fadeIn"
                style={{
                  backgroundColor: "rgba(30,30,30,0.9)",
                  borderLeft: `6px solid ${color}`,
                }}
              >
                <p className="text-lg">
                  <span
                    className="font-bold"
                    style={{ color }}
                  >
                    {e.object.toUpperCase()}
                  </span>{" "}
                  detected with{" "}
                  <b style={{ color }}>{Math.round(e.score * 100)}%</b>{" "}
                  confidence.
                </p>
                <p className="text-sm text-gray-400 mt-1">🕒 {e.time}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
