# The Menace Desktop Pet 🦆🧨

A chaotic, lightweight desktop application that overlays a virtual "pet" onto your screen. Unlike traditional desktop pets that are cute and passive, **The Menace** actively interferes with your workflow in hilarious, unpredictable, and mildly frustrating ways.

![The Menace Preview](https://github.com/iTsSilver321/The-Desktop-Menace-Pet/raw/main/assets/preview.gif) *(Replace with actual preview if available)*

## 🌟 Features

- **Transparent Overlay:** Runs as a borderless, transparent window that sits above all other apps.
- **Click-Through:** Most parts of the window are click-through, so you can keep working... mostly.
- **Dynamic State Machine:** The pet wanders, sits, sleeps, and idles randomly.
- **Chaotic Behaviors (The "Menace" part):**
  - **Cursor Heist:** Grab your mouse and drag it away!
  - **Window Nudge:** Give your active window a little "push".
  - **Muddy Walk:** Leave footprints across your beautiful screen.
- **The Distraction:** Hold up distracting signs or memes.
- **Interactive Tools:**
  - **Yeet:** Click and drag the pet to throw it across the screen with physics!
  - **Water Gun:** Spray the pet to temporarily disable its menace behaviors.
  - **Breadcrumbs:** Drop food for the pet to chase and eat.
- **Panic Button:** Instantly kill the app if things get too chaotic with `Ctrl + Shift + Q`.

## 🛠️ Tech Stack

- **Framework:** Electron (Node.js)
- **Frontend:** Vanilla HTML5, CSS3, and JavaScript
- **System Interaction:** PowerShell scripts for advanced window/cursor manipulation

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v16 or higher recommended)
- [npm](https://www.npmjs.com/)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/iTsSilver321/The-Desktop-Menace-Pet.git
   cd The-Desktop-Menace-Pet
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run the application:**
   ```bash
   npm start
   ```

### 📦 Building for Production

To create a portable executable for Windows:

```bash
npm run dist
```

The output will be in the `dist/` folder.

## 🕹️ Controls

- **`Ctrl + Shift + Q`**: Panic Button (Instantly closes the application).
- **Click and Drag**: Interact with the pet (if implemented).

## 🤝 Contributing

Contributions are welcome! Feel free to open issues for suggestions or pull requests for new chaotic behaviors.

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.

---

*Built with chaos by [iTsSilver321](https://github.com/iTsSilver321)*
