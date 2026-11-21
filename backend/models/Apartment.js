module.exports = (sequelize, DataTypes) => {
  const Apartment = sequelize.define('Apartment', {
    apartment_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    flat_number: { type: DataTypes.STRING(20), allowNull: false },
    block: { type: DataTypes.STRING(20), allowNull: false },
    floor: { type: DataTypes.STRING(10), allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    occupancy_status: { type: DataTypes.ENUM('occupied', 'vacant'), allowNull: false, defaultValue: 'vacant' },
  }, {
    tableName: 'apartments',
    underscored: true,
    timestamps: false,
    indexes: [{ unique: true, fields: ['block', 'flat_number'] }],
  });

  return Apartment;
};
