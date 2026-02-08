'use strict';

// src/decorators/JobHandler.ts
function JobHandler() {
  return function(_target, _propertyKey, descriptor) {
    descriptor.value.__isJobHandler = true;
    return descriptor;
  };
}
function isJobHandler(fn) {
  return typeof fn === "function" && fn.__isJobHandler === true;
}

exports.JobHandler = JobHandler;
exports.isJobHandler = isJobHandler;
//# sourceMappingURL=JobHandler.cjs.map
//# sourceMappingURL=JobHandler.cjs.map