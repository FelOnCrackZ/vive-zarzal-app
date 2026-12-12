# Auditoría de Dependencias (`npm audit`) — Issue #35

**Fecha de revisión:** 2026-12-12  
**Rama:** `chore/35-auditoria-dependencias`

## 1. Vulnerabilidades corregidas
- **`cross-spawn` (Severidad: Crítica — GHSA-ghv9-86vm-4v8m / GHSA-m6qr-m48x-3xhh / GHSA-w3gc-668g-rf8f):** Corregida mediante `npm audit fix`.
- **`glob` (`GHSA-3g3m-2fjr-6pw4`) y `editorconfig -> minimatch` (Severidad: Moderada):** Actualizadas a versiones seguras mediante `npm audit fix` sin cambios disruptivos.

## 2. Vulnerabilidades moderadas aceptadas en `devDependencies` (5 alertas)
No se ejecutó `npm audit fix --force` porque las actualizaciones sugeridas por npm implican degradar herramientas a versiones incompatibles (*breaking downgrades*):

| Paquete vulnerable | Ruta de dependencia | Severidad | Motivo de aceptación / Mitigación |
| :--- | :--- | :--- | :--- |
| `glob <=14.0.5` (`GHSA-c6wh-w8c3-cv3g`) | `sequelize-cli -> js-beautify -> glob` | Moderada | Herramienta CLI exclusiva de desarrollo (`devDependencies`). `npm audit fix --force` degradaría `sequelize-cli` a `6.3.0`. No recibe rutas ni entradas externas en producción. |
| `minimatch 7.0.0 - 11.0.7` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`) | `nodemon` | Moderada | Watcher exclusivo de desarrollo local (`devDependencies`). `npm audit fix --force` degradaría `nodemon` a `3.1.11`. |
