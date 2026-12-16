import axiosWrapper from "./axiosWrapper";
import { TypeOfEvent } from "@interfaces";

const api = axiosWrapper({
  baseURL: "/types-of-events",
});

const findAll = async (signal?: AbortSignal) => {
  const { data } = await api.get<TypeOfEvent[]>("", { signal });
  return data;
};

export const TypesOfEventsService = {
  findAll,
};
