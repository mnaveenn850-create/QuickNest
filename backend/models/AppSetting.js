module.exports = (sequelize, DataTypes) => sequelize.define('AppSetting', {
  setting_key: { type: DataTypes.STRING(60), primaryKey: true },
  setting_value: { type: DataTypes.STRING(255), allowNull: false },
  updated_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
}, {
  tableName: 'app_settings',
  underscored: true,
  createdAt: false,
  updatedAt: 'updated_at',
});
