const { CliError, EXIT } = require('../utils/control');
const { findProject } = require('../utils/session');

module.exports = ({ config, out }) => {
  return {
    async list (projects) {
      out.result(projects || [], print => {
        if (projects?.length) {
          print();

          projects.forEach(project => {
            print(`${project.name} <${project.id}>`);

            if (project.scripts?.length) {
              print(`  Scripts:`);
              project.scripts.forEach(script => {
                print(`    - ${script.name} <${script.id}>`);
              });
            }

            if (project.scenarios?.length) {
              print(`  Scenarios:`);
              project.scenarios.forEach(scenario => {
                print(`    - ${scenario.name} <${scenario.id}> <${scenario.shortcut}>`);
              });
            }

            print();
          });
        } else {
          print(`No projects found!`);
        }
      });
    },
    async use (projects, idOrName) {
      if (!idOrName) {
        throw new CliError('Project not specified! Use a project ID or name.', EXIT.ERROR);
      }

      const project = findProject(projects, idOrName);

      if (!project) {
        throw new CliError(`Project not found: ${idOrName}`, EXIT.ERROR);
      }

      config.setProjectId(project.id);

      out.result({ id: project.id, name: project.name }, print => print(`Using ${project.name} <${project.id}>`));
    }
  };
};
