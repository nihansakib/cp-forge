# Set up this computer

**Check and install** looks for every compiler CP Forge can use, lists what is missing, and installs what you pick. The command runs in a terminal, so you see each step; nothing is installed without your click.

| | Installs with | C / C++ | Python |
|---|---|---|---|
| **Windows** | winget | GCC (WinLibs MinGW-w64) | Python 3.13 |
| **macOS** | Apple's command line tools, Homebrew | Apple clang, plus GNU g++ (`brew install gcc`) | python3 |
| **Linux** | apt, dnf, yum, pacman, zypper, apk | `build-essential` / `gcc-c++` | python3 |

Java, Kotlin, Rust, Go and Node.js can be installed the same way.

- On a new computer the setup dialog opens **by itself** the first time CP Forge starts: one click installs what is missing.
- Windows without winget: CP Forge opens Microsoft's free App Installer in the Store, then goes on by itself.
- A freshly installed compiler works **right away**: CP Forge also looks where installers put things, so you do not need to restart VS Code or edit `PATH`.
- If a run says a compiler is missing, CP Forge looks for it again and offers to install it.
- **CP Forge: Doctor** shows what was found and where.
