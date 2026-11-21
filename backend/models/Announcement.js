module.exports = (sequelize, DataTypes) => {
  const Announcement = sequelize.define('Announcement', {
    announcement_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    admin_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    title: { type: DataTypes.STRING(150), allowNull: false },
    message: { type: DataTypes.STRING(1000), allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: true },
    updated_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    audience: {
      type: DataTypes.ENUM('all', 'resident', 'maintenance_staff'),
      allowNull: false,
      defaultValue: 'all',
    },
  }, {
    tableName: 'announcements',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return Announcement;
};
