# Decisión Técnica: Resolución de alerta de `uuid` en Sequelize (Issue #34)

**Fecha:** 2026-12-12  
**Estado:** Aceptada / Implementada

## Contexto
`npm audit --omit=dev` reportaba una vulnerabilidad moderada (`GHSA-w5hq-g745-h8pq`) en `uuid <11.1.1`, instalada como dependencia transitiva de `sequelize` v6.

## Evaluación de migración a Sequelize v7
Se evaluó la actualización a Sequelize v7 y se descartó para esta etapa debido a su alto costo de migración y riesgo de ruptura:
- **Dialectos separados:** v7 exige migrar a paquetes independientes (`@sequelize/postgres`) y reconfigurar la conexión.
- **Cambios incompatibles (Breaking Changes):** Modifica definiciones de tipos de datos, validaciones estrictas bidireccionales en asociaciones y comportamiento de operadores/consultas.
- **Ecosistema CLI:** Incompatibilidad directa con `sequelize-cli` v6 y el flujo actual de migraciones en `.cjs`.

## Decisión
1. Se mantiene **Sequelize v6** (`6.37.8`) y se añade un `overrides` en `package.json` forzando `uuid` a `^11.1.1` (última rama compatible con CommonJS antes del salto a ESM puro de `uuid` v12+).
2. Se verificó que `npm audit --omit=dev` reporta **0 vulnerabilidades**, las migraciones se ejecutan desde cero sin errores y toda la suite de pruebas (`npm test`) y linter (`npm run lint`) pasan al 100%.
