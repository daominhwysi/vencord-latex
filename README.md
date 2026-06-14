# LaTeX Renderer

A Vencord plugin that parses and renders LaTeX equations properly inside your Discord client using the ultra-fast **KaTeX** math engine.

Example:

Input:

<details>
<pre>
In quantum field theory on curved spacetimes, the partition function `$Z[g]$` under a background metric `$g_{\mu\nu}$` is defined as a functional integral over the field configurations `$\phi$`:

`$$Z[g] = \int \mathcal{D}\phi \, \exp\left( \frac{i}{\hbar} \int d^4x \sqrt{-g} \left( \frac{1}{2} g^{\mu\nu} \nabla_\mu \phi \nabla_\nu \phi - \frac{1}{2} \left( m^2 + \xi R \right) \phi^2 - V(\phi) \right) \right)$$`

Here, `$R$` represents the Ricci curvature scalar, which is defined via the contraction of the Riemann curvature tensor `$R^\alpha{}_{\beta\gamma\delta} = \partial_\gamma \Gamma^\alpha_{\delta\beta} - \partial_\delta \Gamma^\alpha_{\gamma\beta} + \Gamma^\alpha_{\gamma\lambda}\Gamma^\lambda_{\delta\beta} - \Gamma^\alpha_{\delta\lambda}\Gamma^\lambda_{\gamma\beta}$`. To compute the expectation value of the energy-momentum tensor `$\langle T_{\mu\nu} \rangle$`, we take the functional derivative of the effective action `$W = -i \ln Z$` with respect to the metric:

`$$\langle T_{\mu\nu} \rangle = \frac{2}{\sqrt{-g}} \frac{\delta W}{\delta g^{\mu\nu}}$$`

Due to ultraviolet divergences, we regularize the theory by analytical continuation to `$d = 4 - \epsilon$` dimensions, evaluating the one-loop effective action via the heat kernel expansion of the elliptic operator `$\mathcal{A} = -\Box + m^2 + \xi R$`:

`$$K(\tau; x, y) = \langle x | e^{-\tau \mathcal{A}} | y \rangle \sim \frac{1}{(4\pi\tau)^{d/2}} e^{-\frac{\sigma(x,y)}{2\tau}} \sum_{n=0}^{\infty} a_n(x, y) \tau^n$$`

where `$\sigma(x,y)$` is Synge’s world function, and the heat kernel coefficients `$a_n(x, x)$` dictate the counterterms required for renormalization.

</pre>
</details>
Output:

![alt text](docs/image.png)

## Installation

Installing custom plugins in Vencord requires you to build Vencord from source, as the standard installer doesn't support a simple "drag-and-drop" folder for external plugins.

### 1. Prerequisites

You will need a few developer tools installed on your PC first:

- **Git**
- **Node.js**
- **pnpm** (Install via terminal using `npm i -g pnpm`)

---

### ⚡ Quick Setup (One-Click Copy)

If you already have the prerequisites installed, hover over the code blocks below and click the **Copy** button on the right to copy the entire installation script. Then paste and run it in your terminal:

#### For Bash / Zsh / Git Bash:

```bash
npm i -g pnpm && git clone https://github.com/Vendicated/Vencord.git && cd Vencord && pnpm install --frozen-lockfile && mkdir -p src/userplugins && cd src/userplugins && git clone https://github.com/daominhwysi/vencord-latex.git && cd ../.. && pnpm build && pnpm inject
```

#### For PowerShell:

```powershell
npm i -g pnpm; git clone https://github.com/Vendicated/Vencord.git; cd Vencord; pnpm install --frozen-lockfile; New-Item -ItemType Directory -Force -Path src/userplugins; cd src/userplugins; git clone https://github.com/daominhwysi/vencord-latex.git; cd ../..; pnpm build; pnpm inject
```

---

### Step-by-Step Installation

If you prefer to run the commands one by one, follow the steps below:

#### 2. Set Up Vencord from Source

1. Open your terminal or command prompt and clone the official Vencord repository:

```bash
git clone https://github.com/Vendicated/Vencord.git
```

2. Navigate into the cloned folder:

```bash
cd Vencord
```

3. Install the required dependencies:

```bash
pnpm install --frozen-lockfile
```

#### 3. Add Your Custom Plugins

1. Inside your `Vencord` folder, navigate into the `src` directory.
2. Create a brand new folder named exactly **`userplugins`** (if it doesn't already exist).
3. Clone this plugin into that folder:

```bash
cd src/userplugins
git clone https://github.com/daominhwysi/vencord-latex.git
```

_(Ensure the plugin files or its folder sit directly under `src/userplugins/`)_

#### 4. Build and Inject

1. Head back to the root `Vencord` folder in your terminal and run the build command:

```bash
pnpm build
```

2. Fully close Discord, then execute the installer injector:

```bash
pnpm inject
```

3. Follow the terminal prompts to patch your Discord client.

Once finished, open Discord, head over to **User Settings > Vencord > Plugins**, and you should see your custom plugin ready to be toggled on! Let me know if you run into any build errors.
![alt text](docs/image2.png)

## How to Use

To prevent Discord's built-in markdown parser from interfering with LaTeX formatting (such as converting underscores `_` to italics, or asterisks `*` to bold), **you must wrap your formulas inside backticks (inline code ` `).**

### Delimiters Supported

When writing your formulas inside backticks, you can use the following delimiters:

- **Display Mode** (renders larger, centered equations on their own line):
  - Wrap in double dollar signs: `` `$$ E = mc^2 $$` ``
  - Wrap in brackets: `` `\[ \sum_{i=1}^n i = \frac{n(n+1)}{2} \]` ``

- **Inline Mode** (renders smaller equations inline with your paragraph text):
  - Wrap in single dollar signs: `` `$a^2 + b^2 = c^2$` ``
  - Wrap in parentheses: `` `\( f(x) = \sin(x) \)` ``
