// Runs one sketch and takes wiring and stimulus as text on standard input.
#include "sketch.ino"
#include <cstdio>
#include <string>
#include <iostream>

int main() {
  std::string command;
  while (std::cin >> command) {
    if (command == "chain165") std::cin >> board.load165 >> board.clock165 >> board.data165 >> board.chips165;
    else if (command == "chain595") std::cin >> board.data595 >> board.clock595 >> board.latch595 >> board.chips595;
    else if (command == "pin") { int p, v; std::cin >> p >> v; board.external[p] = v; }
    else if (command == "bit") { int p, v; std::cin >> p >> v; board.pins165[p] = v; }
    else if (command == "setup") setup();
    else if (command == "run") {
      unsigned long ms;
      std::cin >> ms;
      const unsigned long end = board.micros + ms * 1000;
      while (board.micros < end) { loop(); board.micros += 250; }
    } else if (command == "read") {
      // Pins the sketch drives, then the latched outputs of the 595 chain.
      for (int p = 0; p < 64; p++) putchar(board.mode[p] == OUTPUT && board.driven[p] ? '1' : '0');
      putchar(' ');
      for (int i = 0; i < 64; i++) putchar(board.latched595[i] ? '1' : '0');
      putchar('\n');
    }
  }
}
