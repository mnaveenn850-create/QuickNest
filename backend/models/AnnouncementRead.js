module.exports = (sequelize, DataTypes) => sequelize.define('AnnouncementRead', {
  announcement_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true },
  user_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true },
}, {
  tableName: 'announcement_reads',
  underscored: true,
  createdAt: 'read_at',
  updatedAt: false,
});
