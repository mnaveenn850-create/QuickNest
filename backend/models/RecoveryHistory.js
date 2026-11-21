module.exports = (sequelize, DataTypes) => sequelize.define('RecoveryHistory', {
  id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  recovery_request_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  previous_status: { type: DataTypes.STRING(40), allowNull: true },
  new_status: { type: DataTypes.STRING(40), allowNull: false },
  changed_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  changed_by_role: { type: DataTypes.STRING(30), allowNull: false },
  remarks: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'item_recovery_history',
  underscored: true,
  createdAt: 'created_at',
  updatedAt: false,
});
