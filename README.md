# DELTA (Digital Electronics Logic Toolkit and Analyzer)

DELTA is a modern, web-based digital logic circuit simulator and analyzer, originally inspired by Logisim. It provides a robust, interactive canvas to design, simulate, and analyze digital electronics directly in your browser.

DELTA is for learning how circuits work by building them: wire up parts, flip switches, watch signals move, and ask a tutor about what you see. No courses, quizzes or grades.

## 🎬 Demo

[![DELTA demo: building circuits by hand, asking the tutor, Visualize, turning a circuit into Arduino code and a counter](docs/demo/delta-demo.gif)](docs/demo/delta-demo.mp4)

The GIF runs at six times normal speed. [Watch the full video](docs/demo/delta-demo.mp4) (MP4, about 8 minutes, no sound).

## Landing page

**Live: <https://jishnu-prasad888.github.io/DELTA/>**

`/landing` is a product page with the whole app running inside it (`demo.html`), with a scripted tutor in place of the AI proxy and nothing saved. It needs no server, so it can be hosted as static files: `npm run build:pages` builds it, and every push to `main` deploys it to GitHub Pages.

## 🚀 Features

- **Simulator**: a canvas with wire routing, undo/redo, click-to-flip input switches, clocked circuits and a timing diagram.
- **Visualize** (optional, from the top bar or View menu): the circuit played slowly, with values travelling along the wires, a switch in each gate closing when its output goes high, and play, pause and step controls.
- **AI tutor**: answers questions about the circuit on your canvas, using its wiring and live signal values. Chats are saved. It can propose circuits, which you choose whether to put on the canvas. It runs on an agent CLI you already have (Claude Code, Codex, Cursor, OpenCode, Antigravity or Kiro), so there are no API keys. See the [AI proxy setup guide](docs/ai-proxy-setup.md).
- **Selecting**: Ctrl or Shift+click or drag a box to pick several parts and move them together. Right-click for actions, including asking the tutor about what you selected.
- **Analysis**: truth table (click a row to set the switches), simplest Boolean expression, and Karnaugh map for combinational circuits.
- **Projects**: named circuits with autosave, examples to start from, and import/export.
- **Accounts (optional)**: sign in to keep circuits and chats on your own DELTA server. Without an account everything stays in the browser. See [accounts and hosting](docs/accounts-and-hosting.md).
- **Code editor**: edit a circuit as a readable netlist.

## Running a circuit on a real board

The **Board** tab turns the circuit on the canvas into an Arduino sketch for an **Arduino Uno**, **Arduino Nano** or **ESP32 DevKit (WROOM-32)**. Copy it into the Arduino IDE and upload it: switches on the input pins drive the circuit, and LEDs on the output pins show the results.

- Pins are chosen automatically and can be changed by hand. Pins that cannot do the job (input-only, flash memory) are refused, and boot-mode and serial pins are never picked for you.
- When there are too few pins, you are told how many are needed. Tick **Add shift registers** to add 74HC165 (input) and 74HC595 (output) chips; the tab shows how to wire them.
- The sketch follows the simulator: the same gate logic, clock edges and feedback behaviour. Unknown (X) outputs read LOW.
- ESP32 pins are 3.3 V only. ESP32-S2, S3 and C3 are not supported.

`npm run test:boards` checks the generated code. With only `g++` installed it runs every library part on a mock board and compares each output with the simulator. To also compile with the real toolchain and run the Uno and Nano firmware on an emulated chip, point `DELTA_TOOLCHAINS` at a folder containing:

```
bin/arduino-cli                 # https://arduino.github.io/arduino-cli/
data/                           # ARDUINO_DIRECTORIES_DATA, with arduino:avr and esp32:esp32 installed
user/                           # ARDUINO_DIRECTORIES_USER
emu/node_modules/avr8js/        # npm install avr8js, run inside emu/
```

## Component Library

- **Logic gates**: AND, OR, NOT, NAND, NOR, XOR, XNOR, and buffer.
- **Routing and encoding**: 2/4/8/16-input multiplexers, 2/4/8/16-output demultiplexers, decoders, encoders, and an 8:3 priority encoder with valid output.
- **Arithmetic and checking**: half/full adders and subtractors, 2-bit multiplier, 1-bit/4-bit comparators, and even/odd parity components.
- **Sequential logic**: NOR/NAND SR latches; clocked SR, D, JK, T, and master-slave flip-flops; D/SR and serial/parallel registers; up/down, ring, Johnson, and modulo-6 counters.
- **Timing elements**: deterministic one-cycle and four-cycle FIFO delays plus a one-cycle inverting delay.

Sequential components use their own `CLK` pins and are rising-edge triggered. All state changes for an edge commit simultaneously, followed by combinational settling. Delay elements use simulation ticks rather than wall-clock propagation time. Pins carry width metadata and the internal signal model is bus-capable, but the current UI constrains every component to one-bit pins.

## 🛠️ Technology Stack

- **Frontend Framework**: [React 18](https://reactjs.org/)
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **State Management**: [Zustand](https://github.com/pmndrs/zustand) with [Immer](https://immerjs.github.io/immer/)
- **Rendering Engine**: [Pixi.js](https://pixijs.com/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **Build Tool**: [Vite](https://vitejs.dev/)

## 🏁 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 22.13 or newer (the account server uses the built-in SQLite)
- npm or yarn
- [Rust](https://www.rust-lang.org/tools/install) with `wasm-pack` (`cargo install wasm-pack`)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Jishnu-Prasad888/DELTA.git
   cd DELTA
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start DELTA:
   ```bash
   npm run dev
   ```
   This runs three things: the web app, the account server (port 8788) and the AI proxy (port 8787). Use `npm run dev:web` for the web app alone.

4. Open your browser and navigate to `http://localhost:5173`.

### The AI tutor

The tutor needs at least one supported agent CLI installed and signed in. Check which ones were found with `npm run ai-proxy -- --list`. To use a specific one, run `npm run dev -- --provider claude`, or pick it under the tutor's message box. Everything else in DELTA works without it.

👉 **[Full setup guide: docs/ai-proxy-setup.md](docs/ai-proxy-setup.md)**

### Building for Production

To create a production-ready build, run:
```bash
npm run build
```
This will compile the TypeScript code and generate a static bundle in the `dist` directory. Run `npm start` to serve the build and the account server together on `http://localhost:8788`.

### Rebuilding the WASM simulation engine

If you change the Rust simulation code in `wasm-code/`, rebuild and copy the bundle into `src/wasm/` with:
```bash
npm run build:wasm
```
The main build (`npm run build`) already runs this step first so the JS bundle always uses the fresh WASM artifacts.

## 📜 License

DELTA is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md).

In short: you may use it, study it, change it and share it for **noncommercial** purposes, including personal learning, hobby projects, and use by schools, universities and charities. You may **not** use it or any part of it commercially: no selling it, no offering it as a paid service, and no building it into a commercial product. The license text is what counts; for any other use, ask the author for permission.
