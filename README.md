# DELTA (Digital Electronics Logic Toolkit and Analyzer)

DELTA is a modern, web-based digital logic circuit simulator and analyzer, originally inspired by Logisim. It provides a robust, interactive canvas to design, simulate, and analyze digital electronics directly in your browser.

## 🚀 Features

- **Interactive Canvas**: Build digital circuits visually using an intuitive, high-performance web canvas powered by Pixi.js.
- **Advanced Wire Routing**: Smart wire drawing interactions with segment anchoring and intuitive snapping to component pins.
- **Customization**: Personalize your circuit designs with individual wire color customization.
- **Robust Editing Tools**: Comprehensive selection, deletion, and undo/redo functionality for seamless schematic editing.
- **State Persistence**: Your circuit designs are automatically saved locally and restored seamlessly across browser refreshes.
- **Modern UI**: Built with a sleek, responsive interface using Tailwind CSS.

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

- [Node.js](https://nodejs.org/) (v16 or higher recommended)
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

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open your browser and navigate to `http://localhost:5173`.

### Building for Production

To create a production-ready build, run:
```bash
npm run build
```
This will compile the TypeScript code and generate a static bundle in the `dist` directory. You can preview the optimized build locally using `npm run preview`.

### Rebuilding the WASM simulation engine

If you change the Rust simulation code in `wasm-code/`, rebuild and copy the bundle into `src/wasm/` with:
```bash
npm run build:wasm
```
The main build (`npm run build`) already runs this step first so the JS bundle always uses the fresh WASM artifacts.

## 📜 License

This project is open-source and available under the MIT License.
