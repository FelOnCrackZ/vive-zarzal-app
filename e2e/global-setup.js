// Se ejecuta una vez antes de todas las pruebas: confirma que la base de datos
// tiene migraciones y seeders (las mismas condiciones que exigen las pruebas de tests/).
// No cierra la conexión: la comparte con global-teardown.js, que la cierra al final.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

export default async function globalSetup() {
  const { sequelize } = await import('../src/libraries/DBConnection.js');
  const { Category, Role, Tag, setupAssociations } = await import(
    '../src/db/models/index.js'
  );

  setupAssociations();

  await sequelize.authenticate();

  const categories = await Category.count();
  const tags = await Tag.count();
  const roles = await Role.count({
    where: { slug: ['admin', 'moderator', 'member'] },
  });

  if (categories === 0 || tags < 2 || roles < 3) {
    throw new Error(
      'Faltan datos base. Ejecuta "npm run test:setup" (migraciones + seeders).'
    );
  }
}