module.exports = (sequelize, DataTypes) => {
  const ResidentApartment = sequelize.define('ResidentApartment', {
    id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    apartment_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    is_current: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    tableName: 'resident_apartment',
    underscored: true,
    createdAt: 'assigned_at',
    updatedAt: false,
  });

  return ResidentApartment;
};
