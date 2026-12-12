# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Self-learners and hobbyists, at mixed levels, learning digital circuits on their own time. They build something, watch how it behaves, and ask why. No instructor, class or deadline.

## Product Purpose

An AI-assisted digital circuit simulator for learning how circuits work. Success: a person can build a circuit, see it run, understand why it behaves that way, and pick the work up again later.

## Positioning

The AI tutor sees the circuit on the canvas and answers about that circuit. It runs through an agent CLI the person already has (Claude Code, Codex, Cursor, Antigravity or Kiro), so DELTA holds no AI keys.

## Operating Context

Used in a desktop browser. A local proxy (`cli-proxy/`) runs the agent CLI. A server in this repo stores accounts, projects and conversations.

## Capabilities and Constraints

- Existing: canvas editor with wire routing, component library (gates, mux/demux, arithmetic, flip-flops, registers, counters, delays), Rust/WASM simulation, timing diagram, netlist code editor.
- Confirmed to add: AI tutor with saved conversation history that can see the circuit; analysis tools (truth table, Boolean expressions, Karnaugh maps); accounts and a backend.
- Backend: self-hosted Node server in this repo with SQLite. No third-party services.
- Every signal is currently one bit wide.

## Brand Commitments

- Name: DELTA (Digital Electronics Logic Toolkit and Analyzer).

## Product Principles

- A simulation and learning tool, not an edtech platform: no courses to complete, quizzes, grades or exam framing.
- Learning happens on the circuit itself: explanations point at what is on the canvas.
- The simulator works without the AI and without being signed in.
- The AI proposes; the person decides what lands on the canvas.

## Evidence on Hand

No users, testimonials or metrics. Do not invent any.
