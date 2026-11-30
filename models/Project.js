const mongoose = require('mongoose');

const ProjectSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Project name is required'], trim: true, maxlength: 60 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  color: { type: String, default: '#4f46e5', match: /^#[0-9a-fA-F]{6}$/ },
  icon: { type: String, default: '📁', maxlength: 8 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }],
}, { timestamps: true });

ProjectSchema.methods.hasAccess = function (userId) {
  const id = String(userId);
  return String(this.owner._id || this.owner) === id || this.members.some((m) => String(m._id || m) === id);
};

module.exports = mongoose.model('Project', ProjectSchema);
