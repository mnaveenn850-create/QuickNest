module.exports = (sequelize, DataTypes) => {
  const Complaint = sequelize.define('Complaint', {
    complaint_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    complaint_code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
    resident_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    apartment_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    title: { type: DataTypes.STRING(150), allowNull: false },
    category_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    // Free-text detail when the resident picks the "Other" category — the
    // category itself stays a normal FK, this is just the elaboration.
    problem_other: { type: DataTypes.STRING(150), allowNull: true },
    priority: {
      type: DataTypes.ENUM('Low', 'Medium', 'High', 'Emergency'),
      allowNull: false,
      defaultValue: 'Low',
    },
    description: { type: DataTypes.TEXT, allowNull: false },
    location: { type: DataTypes.STRING(150), allowNull: true },
    location_area: { type: DataTypes.STRING(40), allowNull: true },
    location_block: { type: DataTypes.STRING(20), allowNull: true },
    location_floor: { type: DataTypes.STRING(10), allowNull: true },
    issue_started_at: { type: DataTypes.DATE, allowNull: true },
    is_recurring: { type: DataTypes.BOOLEAN, allowNull: true },
    affected_area: { type: DataTypes.STRING(200), allowNull: true },
    access_availability: { type: DataTypes.STRING(100), allowNull: true },
    permission_to_enter: { type: DataTypes.BOOLEAN, allowNull: true },
    additional_info: { type: DataTypes.TEXT, allowNull: true },
    status: {
      type: DataTypes.ENUM(
        'Submitted', 'Verified', 'Assigned', 'In Progress',
        'Resolved', 'Resident Confirmed', 'Closed'
      ),
      allowNull: false,
      defaultValue: 'Submitted',
    },
    assigned_staff_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    verified_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    verified_at: { type: DataTypes.DATE, allowNull: true },
    assigned_at: { type: DataTypes.DATE, allowNull: true },
    resolved_at: { type: DataTypes.DATE, allowNull: true },
    resident_confirmed_at: { type: DataTypes.DATE, allowNull: true },
    closed_at: { type: DataTypes.DATE, allowNull: true },
    rating: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true, validate: { min: 1, max: 5 } },
    feedback: { type: DataTypes.TEXT, allowNull: true },
  }, {
    tableName: 'complaints',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    hooks: {
      beforeValidate: (complaint) => {
        if (!complaint.complaint_code) {
          const year = new Date().getFullYear();
          const rand = Math.floor(100000 + Math.random() * 900000);
          complaint.complaint_code = `CMP-${year}-${rand}`;
        }
      },
    },
  });

  return Complaint;
};
