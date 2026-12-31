const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const postcss = require('postcss');

// production
const epicConfig = require('../../../epicConfig');
// dev
// const epicConfig = require('../../epicConfig');

const rootDir = epicConfig.projectDir;
//const projectStylePath = path.resolve(epicConfig.projectStyleDir);
const projectStylePath = path.resolve(epicConfig.projectStyleDir, epicConfig.outputFileName);
const epicThemeDir = epicConfig.epicThemeDir; // Assuming epicConfig.epicThemeDir is the directory path
const prebuiltStylesPath = path.join(epicThemeDir, 'pre-light.css');

// Check if the Sass file exists, if not, create an empty one
if (!fs.existsSync(prebuiltStylesPath)) {
  fs.writeFileSync(prebuiltStylesPath, '', 'utf8');
  console.log(`Sass file created at ${prebuiltStylesPath}`);
}

// Function to parse HTML and Nunjucks files and extract utility classes
function extractUtilityClasses(rootDir, filePatterns) {
  const utilityClasses = new Set();

  // Recursive function to traverse directories and process files
  function traverseDir(dir) {
    const files = fs.readdirSync(dir);
    files.forEach(file => {
      const filePath = path.join(dir, file);
      const stat = fs.statSync(filePath);

      if (stat.isDirectory()) {
        // Recursively traverse subdirectories
        traverseDir(filePath);
      } else {
        // Process files based on file patterns
        if (filePatterns.some(pattern => filePath.match(pattern))) {
          const content = fs.readFileSync(filePath, 'utf8');
          const $ = cheerio.load(content);
          $('[class]').each((index, element) => {
            const classes = $(element).attr('class').split(/[\t\n\f\r ]+/);
            classes.forEach(className => {
              if (className.match(/^([a-z]+-)*[a-z0-9]+$/)) {
                utilityClasses.add(className);
              }
            });
          });
        }
      }
    });
  }

  // Traverse the root directory
  traverseDir(rootDir);

  return Array.from(utilityClasses);
}

// Define file patterns
const filePatterns = [/\.html$/, /\.njk$/, /\.md$/];


// Extract utility classes from the specified directories and file types
const utilityClasses = extractUtilityClasses(rootDir, filePatterns);

// Read Prebuilt stylesheet
const prebuiltStyles = fs.readFileSync(prebuiltStylesPath, 'utf8');

// Compare classes
const usedClasses = [':root', 'body', 'h1', 'h2', 'h3', 'img', 'a', 'ul', 'pre', 'code']; // Added ':root' here
utilityClasses.forEach(className => {
  if (prebuiltStyles.includes(`.${className}`)) {
    usedClasses.push(className);
  }
});

// Parse the CSS using postcss
const root = postcss.parse(prebuiltStyles);
const isUsed = rule => usedClasses.some(className => rule.selector.includes(className));

function hasRelevantContent(block) {
  let keep = false;
  block.walk(node => {
    // Nested resources and groups can affect the cascade without a matching selector.
    if ((node.type === 'rule' && isUsed(node)) || (node.type === 'atrule' && node.name.toLowerCase() !== 'media')) {
      keep = true;
      return false;
    }
  });
  return keep;
}

// Prune the original tree in place. Keep matching media blocks intact and preserve
// other at-rules conservatively, including layer order, font faces and keyframes.
root.each(node => {
  if ((node.type === 'rule' && !isUsed(node) && !hasRelevantContent(node)) ||
      (node.type === 'atrule' && node.name.toLowerCase() === 'media' && !hasRelevantContent(node)) ||
      (node.type === 'comment' && /^#\s*sourceMappingURL=/.test(node.text))) {
    node.remove();
  }
});
const newStylesContent = root.toString();

// Write the new styles content to the file
fs.writeFileSync(projectStylePath, newStylesContent, 'utf8');

console.log(`Styles written to ${projectStylePath}`);
