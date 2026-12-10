const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_DIR = '/workspace/QwenRisk9'; // Absolute project root

// Middleware
app.use(express.json());
app.use(express.static(path.join(BASE_DIR, 'public')));

// Serve index.html for all routes that don't match files
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Development server
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
