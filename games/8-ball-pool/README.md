 HTML5 8-Ball Billiards Simulation Engine

A high-performance, zero-dependency 8-Ball pool game rendered natively via the HTML5 Canvas API and powered by a custom 2D physics loop and procedural Web Audio engine.

![HTML5 Canvas](https://img.shields.io/badge/HTML5-Canvas Engine-orange) ![JavaScript](https://img.shields.io/badge/Vanilla-ES6+-yellow) ![Audio](https://img.shields.io/badge/Web_Audio-Synthesis-blue) ![Dependencies](https://img.shields.io/badge/Dependencies-0-brightgreen)

---

## 🎯 Architecture & Technical Highlights

* **120Hz Fixed-Timestep Physics Engine:** Eliminates frame-rate dependence across variable display refresh rates (60Hz, 120Hz, 144Hz+) using an accumulator loop for deterministic collision resolution.
* **Raycasted Trajectory Guidance:** Real-time impact point determination, ghost-ball positioning, target ball momentum vectors, and 90° cue ball tangent deflection prediction.
* **Procedural Sound Synthesis:** Dynamic audio generation via the browser's `AudioContext`—synthesizing cue impact dynamics, ball-to-ball collisions, and cushion friction without external media assets.
* **Complex Surface Mechanics:** Implements exponential velocity decay, non-linear rolling friction ease-out, top/backspin cue transfer, and english deflection off cushions.
* **Hybrid Input Pipeline:** Sub-pixel mouse aiming, micro-degree keyboard angle adjustments, mouse wheel fine-tuning, and direct keyboard shot triggering.

---

## 🎮 Input & Controls

| Input Action | Mapping | Description |
| :--- | :--- | :--- |
| **Direct Aiming** | `Mouse Movement / Drag` | Coarse direction pointing |
| **Fine Precision** | `Left / Right Arrows` or `Scroll` | Micro-degree aiming adjustments |
| **Ultra-Fine Aim** | `Shift` + `Arrow Keys / Scroll` | High-precision alignment |
| **Power Adjustment** | `Up / Down Arrows` | Increment / Decrement stroke power |
| **Execute Shot** | `Enter Key` | Fire cue ball at designated power |

---

## 🚀 Quick Start

Because this engine utilizes native web standards, no compilation steps, bundlers, or `node_modules` are required.

Link To The Game:
https://codeneel007-hub.github.io/8-Ball-Pool---Velvet-Break/
