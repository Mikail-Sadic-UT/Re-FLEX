# AGENTS.md

## Repository map

- `Docs/` holds project documentation. Start with the [Docs README](Docs/README.md) for the latest Senior Design 1 System Design Report.
- `Firmware/arm/` and `Firmware/sleeve/` are independent ESP-IDF applications.
- `Hardware/ARM-PCB/` and `Hardware/SLEEVE-PCB/` hold the KiCad designs. `Mechanical/` holds mechanical design files.
- `Software/ReFLEX-Dashboard/` holds the Next.js dashboard and its Arduino bench sketch. Consult the [dashboard's AGENTS.md](Software/ReFLEX-Dashboard/AGENTS.md) for Next.js-specific guidance.

## Build and verify

- Firmware uses C and ESP-IDF **v6.1.1**. Both applications default to `esp32s3`. `esp32` and `esp32s31` are secondary targets. Keep pin and peripheral settings specific to the board they describe.
- In an ESP-IDF terminal at the repository root, build the affected application with `idf.py -C Firmware/arm build` or `idf.py -C Firmware/sleeve build`. See the [Firmware README](Firmware/README.md) for VS Code and UART flashing.
- For dashboard changes, run `npm ci` when dependencies need installing, then `npm run lint` and `npm run build` from `Software/ReFLEX-Dashboard/`.
- Report the targets built and any behavior actually verified on hardware.

## Repository conventions

- Keep `sdkconfig.defaults`, dependency lockfiles, and KiCad design sources under version control. Keep generated builds, local VS Code settings, KiCad backups, and Wi-Fi credentials out of commits.
- When a change affects more than one subsystem, update the relevant shared interface documentation in `Docs/` alongside the change.
- When writing or changing code, use Doxygen-style comments to document public interfaces and behavior that callers need to understand. Update the relevant README, setup guide, or interface documentation alongside the change.

## Git workflow

- Use `Mika`, `Anish`, `Matias`, and `Jett` as personal development branches. Push development work to a branch and bring finalized work into `main` through a pull request. Each team member can manage their own sandbox branch.
- For a feature, prefer branching from your personal branch, pushing the feature branch, and merging it back into your personal branch when it is ready. Use `feature/<name>/<short-description>`, for example `feature/Mika/sleeve-calibration` from `Mika`. Git cannot store both `Mika` and `Mika/something` as branch names.
- At the start of each development session, run `git status --short --branch` and `git fetch origin`, then check for commits from `main` that your branch is missing with `git rev-list --count HEAD..origin/main`. A nonzero count means your branch is behind `main`.
- Keep your personal branch current by merging `origin/main` into it when it is behind, especially before starting a feature or opening a pull request into `main`. If you are already on a feature branch, merge the updated personal branch into it. Check the working tree first and flag conflicts or local work that makes the merge unsafe.
- For agent-authored commits, use a kernel-style message with a short imperative subject, a blank line, and a brief body explaining what changed and why. A subsystem prefix is useful, for example `firmware: Log sleeve calibration status`.
- A human `Signed-off-by:` is optional, use if set up or available. Agents must never add `Co-authored-by:` or `Signed-off-by:` trailers identifying themselves.
