// The pins of each supported board, and what each one can safely do.

export type BoardId = 'uno' | 'nano' | 'esp32';

export interface BoardPin {
  /** As printed on the board. */
  name: string;
  /** How the pin is written in a sketch. */
  code: string;
  output: boolean;
  pullup: boolean;
  /** Read with analogRead: the pin has no digital input. */
  analogOnly?: boolean;
  /** Never chosen automatically; the reason is shown if it is picked by hand. */
  caution?: string;
}

export interface Board {
  id: BoardId;
  name: string;
  /** Board name for arduino-cli. */
  fqbn: string;
  volts: 5 | 3.3;
  pins: BoardPin[];
  notes: string[];
  /** Bytes of RAM and flash the circuit may use, leaving room for the core. */
  ramBudget: number;
  flashBudget: number;
}

const pin = (name: string, code: string, extra: Partial<BoardPin> = {}): BoardPin =>
  ({ name, code, output: true, pullup: true, ...extra });

const SERIAL = 'is used for uploading and the serial monitor: disconnect it while you upload';

function avrPins(): BoardPin[] {
  return [
    ...Array.from({ length: 11 }, (_, i) => pin(`D${i + 2}`, String(i + 2))),
    ...Array.from({ length: 6 }, (_, i) => pin(`A${i}`, `A${i}`)),
    pin('D13', '13'),
    pin('D0', '0', { caution: SERIAL }),
    pin('D1', '1', { caution: SERIAL }),
  ];
}

const gpio = (n: number, extra: Partial<BoardPin> = {}) => pin(`GPIO${n}`, String(n), extra);
const inputOnly = (n: number) => gpio(n, { output: false, pullup: false });

export const BOARDS: Record<BoardId, Board> = {
  uno: {
    id: 'uno', name: 'Arduino Uno', fqbn: 'arduino:avr:uno', volts: 5,
    pins: avrPins(),
    notes: ['D13 also drives the on-board LED, so prefer it for outputs.'],
    ramBudget: 1500, flashBudget: 28000,
  },
  nano: {
    id: 'nano', name: 'Arduino Nano', fqbn: 'arduino:avr:nano', volts: 5,
    pins: [
      ...avrPins(),
      pin('A6', 'A6', { output: false, pullup: false, analogOnly: true }),
      pin('A7', 'A7', { output: false, pullup: false, analogOnly: true }),
    ],
    notes: [
      'D13 also drives the on-board LED, so prefer it for outputs.',
      'A6 and A7 can only be inputs.',
      'Many Nano clones need "ATmega328P (Old Bootloader)" selected to upload.',
    ],
    ramBudget: 1500, flashBudget: 26000,
  },
  esp32: {
    id: 'esp32', name: 'ESP32 DevKit (WROOM-32)', fqbn: 'esp32:esp32:esp32', volts: 3.3,
    pins: [
      ...[4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33].map((n) => gpio(n)),
      ...[34, 35, 36, 39].map(inputOnly),
      gpio(2, { caution: 'is a boot-mode pin and drives the on-board LED: it must not be held high while uploading' }),
      gpio(5, { caution: 'is a boot-mode pin: its level at power-up changes how the chip starts' }),
      gpio(12, { caution: 'is a boot-mode pin: if it is high at power-up the board will not start' }),
      gpio(15, { caution: 'is a boot-mode pin: holding it low at power-up silences the boot messages' }),
      gpio(0, { caution: 'is the BOOT button: if it is low at power-up the board waits for an upload' }),
      gpio(1, { caution: SERIAL }),
      gpio(3, { caution: SERIAL }),
    ],
    notes: [
      'ESP32 pins are 3.3 V only. Never connect a 5 V signal to them, and power any added chips from 3V3.',
      'GPIO34, 35, 36 (VP) and 39 (VN) can only be inputs and have no internal pull-up.',
      'GPIO6 to 11 are wired to the flash memory and cannot be used.',
      'On WROVER modules GPIO16 and 17 are taken by extra memory.',
      'ESP32-S2, S3 and C3 boards have different pins and are not covered here.',
    ],
    ramBudget: 64000, flashBudget: 200000,
  },
};
