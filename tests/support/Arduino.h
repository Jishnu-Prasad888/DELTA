// A stand-in for the Arduino core, so generated sketches can run on a PC.
// The shift register chips are modelled from their datasheets: they react to
// edges on their control pins, exactly as the wired-up parts would.
#pragma once
#include <stdint.h>
#include <string.h>

#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define PROGMEM
#define pgm_read_byte(address) (*(const uint8_t *)(address))
static const uint8_t A0 = 14, A1 = 15, A2 = 16, A3 = 17, A4 = 18, A5 = 19, A6 = 20, A7 = 21;

struct MockBoard {
  int mode[64] = {0};
  int driven[64];   // what the sketch writes
  int external[64]; // what is wired to the pin: -1 for nothing
  unsigned long micros = 0;
  // 74HC165 chain
  int load165 = -1, clock165 = -1, data165 = -1, chips165 = 0;
  uint8_t pins165[64] = {0}, shift165[64] = {0};
  // 74HC595 chain
  int data595 = -1, clock595 = -1, latch595 = -1, chips595 = 0;
  uint8_t shift595[64] = {0}, latched595[64] = {0};
  MockBoard() { for (int i = 0; i < 64; i++) { external[i] = -1; driven[i] = 0; } }

  void write(int pin, int value) {
    const int before = driven[pin];
    driven[pin] = value;
    if (pin == load165 && value == LOW) reload();
    if (pin == clock165 && before == LOW && value == HIGH && (load165 < 0 || driven[load165] == HIGH)) {
      // Every bit moves towards QH; chip 0's QH goes to the board.
      for (int i = 0; i < chips165 * 8 - 1; i++) shift165[i] = shift165[i + 1];
      if (chips165) shift165[chips165 * 8 - 1] = 0;
    }
    if (pin == clock595 && before == LOW && value == HIGH) {
      for (int i = chips595 * 8 - 1; i > 0; i--) shift595[i] = shift595[i - 1];
      if (chips595) shift595[0] = driven[data595];
    }
    if (pin == latch595 && before == LOW && value == HIGH) memcpy(latched595, shift595, sizeof shift595);
  }
  // shift165[] is in output order: chip 0 H..A, then chip 1 H..A.
  void reload() {
    for (int chip = 0; chip < chips165; chip++)
      for (int i = 0; i < 8; i++) shift165[chip * 8 + i] = pins165[chip * 8 + 7 - i];
  }
  int read(int pin) {
    if (pin == data165) return chips165 ? shift165[0] : LOW;
    if (mode[pin] == OUTPUT) return driven[pin];
    if (external[pin] >= 0) return external[pin];
    return mode[pin] == INPUT_PULLUP ? HIGH : LOW;
  }
};

static MockBoard board;

inline void pinMode(int pin, int mode) { board.mode[pin] = mode; }
inline void digitalWrite(int pin, int value) { board.write(pin, value ? HIGH : LOW); }
inline int digitalRead(int pin) { return board.read(pin); }
inline int analogRead(int pin) { return board.external[pin] == 1 ? 1023 : 0; }
inline unsigned long millis() { return board.micros / 1000; }
inline void delay(unsigned long ms) { board.micros += ms * 1000; }
inline void delayMicroseconds(unsigned int us) { board.micros += us; }
