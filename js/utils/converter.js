module.exports = {
  apiBotTypes: {
    protocol: 'HTTP',
    browser: 'BROWSER',
    playwright: 'PLAYWRIGHT'
  },
  createCodeCommandFromJavaScript (js) {
    return {
      type: 'code',
      code: js,
      language: 'javascript',
      enabled: true
    };
  },
  /**
   * A Playwright script is a Playwright Test spec (JavaScript or TypeScript) that runs as a single
   * playwright command, not a javascript code step.
   */
  createPlaywrightCommand (source) {
    return {
      type: 'playwright',
      code: source,
      enabled: true
    };
  },
  /**
   * The commands to send for a local script file, given the bot type it plays as.
   */
  createCommandsFromSource (type, source) {
    if (type === 'playwright') {
      return [module.exports.createPlaywrightCommand(source)];
    } else {
      return [module.exports.createCodeCommandFromJavaScript(source)];
    }
  }
};
