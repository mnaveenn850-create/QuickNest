module.exports = (sequelize, DataTypes) => {
  const ComplaintHistory = sequelize.define('ComplaintHistory', {
    history_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    complaint_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    previous_status: { type: DataTypes.STRING(30), allowNull: true },
    new_status: { type: DataTypes.STRING(30), allowNull: false },
    updated_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    remarks: { type: DataTypes.TEXT, allowNull: true },
  }, {
    tableName: 'complaint_history',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return ComplaintHistory;
};
