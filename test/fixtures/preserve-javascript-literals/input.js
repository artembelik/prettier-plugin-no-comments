const example = "// delete";
const comment = /^\/\/\s+delete$/;
export const matches = comment.test(example);
