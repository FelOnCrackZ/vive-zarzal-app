// Se ejecuta una vez al terminar: borra lo que crearon las pruebas, también
// lo que haya quedado de corridas anteriores que se cortaron a la mitad.
import { Op } from 'sequelize';
import { CATEGORY_PREFIX, USER_PREFIX } from './env.js';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

export default async function globalTeardown() {
  const { sequelize } = await import('../src/libraries/DBConnection.js');
  const { Category, Comment, Publication, Report, User, setupAssociations } =
    await import('../src/db/models/index.js');

  setupAssociations();

  try {
    const users = await User.findAll({
      attributes: ['id'],
      where: { username: { [Op.like]: `${USER_PREFIX}%` } },
    });
    const userIds = users.map((user) => user.id);

    if (userIds.length) {
      const publications = await Publication.findAll({
        attributes: ['id'],
        where: { userId: userIds },
      });
      const comments = await Comment.findAll({
        attributes: ['id'],
        where: { userId: userIds },
      });

      // Los reportes se borran primero, igual que en las pruebas de tests/.
      await Report.destroy({
        where: {
          [Op.or]: [
            { reporterId: userIds },
            { reviewedBy: userIds },
            { publicationId: publications.map((item) => item.id) },
            { commentId: comments.map((item) => item.id) },
          ],
        },
      });

      await User.destroy({ where: { id: userIds } });
    }

    await Category.destroy({
      where: { name: { [Op.like]: `${CATEGORY_PREFIX}%` } },
    });
  } finally {
    await sequelize.close();
  }
}
