const Package = require('../../package.json');

module.exports = ({ out }) => {
  return async function version () {
    out.result({ version: Package.version }, print => print(Package.version));
  };
};
