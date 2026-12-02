const mongoose = require("mongoose");

const supportsTransactions = async () => {
  const admin = mongoose.connection.db.admin();

  let result;

  try {
    result = await admin.command({ hello: 1 });
  } catch (error) {
    // Support older MongoDB versions.
    if (
      error.code === 59 ||
      error.codeName === "CommandNotFound"
    ) {
      result = await admin.command({ isMaster: 1 });
    } else {
      throw error;
    }
  }

  return Boolean(
    result.setName || result.msg === "isdbgrid"
  );
};

const runWithTransaction = async (
  transactionOperation,
  fallbackOperation
) => {
  const supported = await supportsTransactions();

  if (!supported) {
    return fallbackOperation();
  }

  let result;

  await mongoose.connection.transaction(async (session) => {
    result = await transactionOperation(session);
  });

  return result;
};

module.exports = {
  supportsTransactions,
  runWithTransaction,
};