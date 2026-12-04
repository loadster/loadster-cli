module.exports = ({ config, out }) => {
  return async function logout () {
    config.removeAuthToken();

    if (config.isAuthTokenFromEnvironment()) {
      out.warn('Note: LOADSTER_TOKEN is still set, so commands keep using it until you unset it.');
    }

    out.result({ loggedOut: true }, print => print('Logged out.'));
  };
};
