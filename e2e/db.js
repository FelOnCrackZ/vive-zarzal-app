// Acceso a la base de datos solo para preparar y verificar datos de las pruebas
// (asignar roles, consultar reportes). Lo que se prueba va siempre por el navegador.
import {
  Report,
  Role,
  User,
  setupAssociations,
} from '../src/db/models/index.js';

setupAssociations();

export async function grantRole(username, roleSlug) {
  const user = await User.findOne({ where: { username } });
  const role = await Role.findOne({ where: { slug: roleSlug } });

  if (!user || !role) {
    throw new Error(`No se pudo asignar el rol "${roleSlug}" a "${username}".`);
  }

  await user.addRole(role);
}

export async function findReportByReporter(username) {
  const user = await User.findOne({ where: { username } });
  return Report.findOne({ where: { reporterId: user.id } });
}

export async function findReportByPublication(publicationId) {
  return Report.findOne({ where: { publicationId } });
}

export async function reloadReport(id) {
  return Report.findByPk(id);
}
