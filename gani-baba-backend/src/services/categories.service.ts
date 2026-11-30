import { db } from "../config/database";
import { categoriesModel, NewCategory, productsModel } from "../schemas";
import { ConflictError } from "./utils/errors.utils";
import { eq } from "drizzle-orm";

export const createCategory = async (data: NewCategory) => {
  const [newCategory] = await db
    .insert(categoriesModel)
    .values(data)
    .returning();
  return newCategory;
};

export const getCategories = async () => {
  return await db.select().from(categoriesModel);
};

export const getCategoryById = async (id: number) => {
  return await db.query.categoriesModel.findFirst({
    where: eq(categoriesModel.categoryId, id),
    with: { products: true },
  });
};

export const updateCategory = async (
  id: number,
  data: Partial<NewCategory>
) => {
  const [updated] = await db
    .update(categoriesModel)
    .set(data)
    .where(eq(categoriesModel.categoryId, id))
    .returning();

  if (!updated) return undefined;

  return getCategoryById(id);
};

export const deleteCategory = async (id: number) => {
  return await db.transaction(async (tx) => {
    // Locking the row stops anything new from referencing it meanwhile
    await tx
      .select({ id: categoriesModel.categoryId })
      .from(categoriesModel)
      .where(eq(categoriesModel.categoryId, id))
      .for("update");

    const [inUse] = await tx
      .select({ id: productsModel.categoryId })
      .from(productsModel)
      .where(eq(productsModel.categoryId, id))
      .limit(1);
    if (inUse) {
      throw ConflictError(
        "This category still has products. Move or delete them first.",
      );
    }

    const deleted = await tx
      .delete(categoriesModel)
      .where(eq(categoriesModel.categoryId, id))
      .returning({ categoryId: categoriesModel.categoryId });

    return { success: deleted.length > 0 };
  });
};