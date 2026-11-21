module.exports = (sequelize, DataTypes) => {
  const RecoveryRequest = sequelize.define('RecoveryRequest', {
    id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    request_id: { type: DataTypes.STRING(20), allowNull: false, unique: true },
    resident_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    apartment_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    room_number: { type: DataTypes.STRING(40), allowNull: false },
    check_in_date: { type: DataTypes.DATEONLY, allowNull: false },
    check_out_date: { type: DataTypes.DATEONLY, allowNull: false },
    item_name: { type: DataTypes.STRING(120), allowNull: false },
    item_category: { type: DataTypes.STRING(40), allowNull: false },
    item_description: { type: DataTypes.TEXT, allowNull: false },
    last_seen_location: { type: DataTypes.STRING(150), allowNull: false },
    missing_date: { type: DataTypes.DATEONLY, allowNull: false },
    item_photo: { type: DataTypes.STRING(255), allowNull: true },
    additional_info: { type: DataTypes.TEXT, allowNull: true },
    found_item_photo: { type: DataTypes.STRING(255), allowNull: true },
    status: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'Submitted' },
    admin_remarks: { type: DataTypes.TEXT, allowNull: true },
    verified_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    closed_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'item_recovery_requests',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });
  return RecoveryRequest;
};
