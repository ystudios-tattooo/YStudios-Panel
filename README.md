# YStudios Panel

Panel web y escritorio para administrar servidores Minecraft, Rust y FiveM desde Windows o GitHub Codespaces.

## Escritorio

```powershell
npm install
npm run desktop
```

El servidor local predeterminado es:
`C:\Users\yaret\Desktop\Survival Clasico 1.21.4 Y Studios`

También puede indicarse otra ruta:

```powershell
$env:MINECRAFT_DIR="C:\ruta\al\servidor"
npm start
```

## Navegador

```powershell
npm start
```

Abrir `http://localhost:3000`.

## Codespaces

Este repositorio incluye `.devcontainer/devcontainer.json`. Al abrirlo en un Codespace:

1. Ejecutar `npm install`.
2. Ejecutar `npm start`.
3. Abrir el puerto reenviado `3000`.

Para proteger el panel en Codespaces, configurar `YSTUDIOS_TOKEN` antes de iniciarlo.
