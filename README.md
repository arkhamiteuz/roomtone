# Roomtone

[O‘zbekcha qo‘llanma](README.uz.md)

Roomtone is a local room acoustics simulator and auralization workstation built with Vite, React, TypeScript, Tailwind CSS, Three.js, Web Workers, and Web Audio. Audio uploads are decoded in the browser.

## Preview

[Open live demo](https://arkhamiteuz.github.io/roomtone/)

[![Roomtone interface](docs/preview.jpg)](https://arkhamiteuz.github.io/roomtone/)

## Run locally

From the project directory, use Node 22.12+ or a newer supported release.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Run the engine tests with `npm test` and build the static app with `npm run build`.

## Use the simulator

The interface is available in **English** and **O‘zbekcha**. Choose a language from the selector or open the app with `?lang=en` or `?lang=uz`. Language is independent of **Simple** and **Advanced**. Both modes keep the current room and audio selection while you switch.

- Choose a room preset. Drag corners, the speaker, and the mic in Floor plan. Focus a handle and use the arrow keys to move it in 5 cm increments. The plan updates during dragging and recalculates the room response when you release the handle. In Simple, you can also choose a positioning button and click or tap inside the plan.
- Select a surface in the inspector or on the plan. Change its material, set the ceiling or device height, or add wall-mounted foam and bass traps.
- Switch to 3D view to orbit and inspect the cutaway. Heatmap and Ray paths work in both views. The heatmap legend shows relative energy within the selected band and room.
- Play either built-in test sound or upload a WAV or MP3. Use Dry and Wet for A/B comparison or change Mix while audio plays. Built-in samples repeat until paused by default. Uploaded audio plays once unless you enable looping. The waveform shows the beginning of the computed stereo impulse response.
- Select Auto-Treat Room to test panels and traps against the 0.20–0.40 s decay target. The optimizer prioritizes first-reflection locations and energetic bass corners. It can add a ceiling cloud when wall treatment alone leaves a strong vertical reflection path. Undo restores the room before treatment.

## Model

The worker traces a deterministic Fibonacci sphere with 15,000 rays by default and up to 35 bounces per ray. Reflection energy uses three absorption bands, air attenuation, and material-dependent scattering. Direct and first- and second-order specular paths come from image sources with visibility checks. Traced microphone arrivals and room energy shape a 44.1 kHz stereo IR with discrete early reflections and a decorrelated velvet-noise tail. The probability of a ray intersecting the receiver accounts for geometric spreading in the stochastic part of the response.

RT60 uses room-wide band energy decay with a finite-bounce correction for reflective rooms. EDT and C80 come from the synthesized microphone IR. Axial modes use the room bounds and provide approximate frequencies in irregular rooms. The low-band map combines geometric energy and a standing-wave approximation. These metrics support virtual comparisons. Results can vary with geometry, source and mic placement, ray count, and the assumed material coefficients. [Decay and clarity metric definitions](https://www.mathworks.com/help/audio/ref/rt60.html)

The production build loads the Three.js renderer when the 3D view is first opened. For static hosting, serve the contents of `dist/` over HTTP(S).

## License

The project source code is licensed under the [MIT License](LICENSE).
