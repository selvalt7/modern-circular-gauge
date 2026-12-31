# Contributing to Modern Circular Gauge

Thanks for taking the time to contribute! Every thoughtful bug report, documentation improvement, and code change makes this project better.

Repository: [Modern Circular Gauge](https://github.com/selvalt7/modern-circular-gauge).

Target branches: 
- `main` for quick and important fixes.
- `dev` for new features and also non important fixes.

## Development setup

1. Clone this repository into your `config/www` folder using git:
```
$ git clone https://github.com/selvalt7/modern-circular-gauge.git
```
2. Add a reference to the card in the frontend resources page


### Instructions

*Requires `nodejs` & `npm`.*

1. Move into the `modern-circular-gauge` repo, checkout the *dev* branch & install dependencies:
```console
$ cd modern-circular-gauge && git checkout dev && npm install
```

2. Make changes to the source code.

3. Build the source by running:
```console
$ npm run build
```
The new `modern-circular-gauge.js` will be build in `dist` folder

4. Refresh your browser to see changes
   
   **Note:** Make sure to disable browser cache

## Reporting issues

Search existing issues first. For a bug report, include steps to reproduce, expected and actual behavior, and your environment. Discuss substantial changes before starting work.

## Pull requests

Keep pull requests focused on one change. Explain the problem, your approach, and how you tested it. Link any related issues and respond to review feedback constructively. Pull request titles must follow [Angular conventional commits](https://www.conventionalcommits.org/en/v1.0.0/#specification) for release changelog generation, commits doesn't need to follow the convention.

## Beyond code

Code is only one way to help. You can improve documentation, reproduce an issue, suggest clearer wording, or help someone get started.

## Attribution

This guide is based on the **contributing.md**. [Make your own](https://contributing.md)!
