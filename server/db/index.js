// Barrel file: re-exports the data layer so callers can import from "../db"
// or "../db/index.js" and get any function. Internal modules should prefer
// importing from the specific sub-module (../db/connection, ../db/members, …)
// to keep dependency graphs narrow and avoid circular imports.

export { db, initDb } from "./connection.js";

export { createSession, getSession, deleteSession } from "./sessions.js";

export {
  getMember, listMembers, listDivisions, getDivision, massageMember,
} from "./members.js";

export {
  getSpacesTree, getSpacesTreeForUser, getAllLists, getList,
  createSpace, updateSpace, deleteSpace,
  createFolder, updateFolder, deleteFolder,
  createList, updateList, deleteList,
  setListLeader, setListMembers, getListMembers,
  getAllTasksWithList,
} from "./spaces.js";

export {
  addTask, updateTask, deleteTask, appendTaskComment, addCustomField,
} from "./tasks.js";

export {
  getGoalsForUser, listAllGoals, getCandidatesForList, getGoal,
  createGoal, updateGoal, updateKrInDb, deleteGoal,
  listGoalComments, addGoalComment, deleteGoalComment,
  setGoalLeader, setGoalMembers,
} from "./goals.js";

export {
  recordLog, listActivityLog, countActivityLog,
} from "./activity.js";
