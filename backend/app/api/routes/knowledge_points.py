import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from pydantic import BaseModel

from app.models import (
    KnowledgePoint,
    KnowledgePointCreate,
    KnowledgePointPublic,
    KnowledgePointsPublic,
    KnowledgePointUpdate,
    KnowledgeRelation,
    KnowledgeRelationCreate,
    KnowledgeRelationPublic,
    LessonPlanCreate,
    RelationType,
)


class SubgraphEdge(BaseModel):
    source_id: str
    target_id: str
    relation_type: str


class SubgraphResponse(BaseModel):
    nodes: list[dict]
    edges: list[SubgraphEdge]

router = APIRouter(prefix="/knowledge-points", tags=["knowledge-points"])


# ==================== 全图查询 ====================


@router.get("/graph/full", response_model=SubgraphResponse)
def get_full_graph(session: SessionDep, current_user: CurrentUser) -> Any:
    """获取当前用户所有知识点及其关系的全图"""
    if current_user.is_superuser:
        nodes = session.exec(select(KnowledgePoint)).all()
        edges = session.exec(select(KnowledgeRelation)).all()
    else:
        nodes = session.exec(select(KnowledgePoint).where(KnowledgePoint.owner_id == current_user.id)).all()
        kp_ids = [n.id for n in nodes]
        edges = session.exec(select(KnowledgeRelation).where(KnowledgeRelation.source_id.in_(kp_ids))).all()
    return SubgraphResponse(
        nodes=[{"id": str(n.id), "name": n.name, "subject": n.subject, "description": n.description or ""} for n in nodes],
        edges=[SubgraphEdge(source_id=str(e.source_id), target_id=str(e.target_id), relation_type=e.relation_type.value) for e in edges],
    )


# ==================== 知识点 CRUD ====================

@router.get("/", response_model=KnowledgePointsPublic)
def read_knowledge_points(
      session: SessionDep,
      current_user: CurrentUser,
      skip: int = 0,
      limit: int = 100,
      subject: str | None = Query(default=None, description="按学科筛选"),
      grade_level: str | None = Query(default=None, description="按学段筛选"),
      search: str | None = Query(default=None, description="按名称搜索"),
  ) -> Any:
      """获取知识点列表，支持按学科、学段筛选和名称搜索"""
      # 基础查询：只看自己的或所有（超级管理员看所有）
      if current_user.is_superuser:
          count_statement = select(func.count()).select_from(KnowledgePoint)
          statement = select(KnowledgePoint)
      else:
          count_statement = (
              select(func.count())
              .select_from(KnowledgePoint)
              .where(KnowledgePoint.owner_id == current_user.id)
          )
          statement = select(KnowledgePoint).where(
              KnowledgePoint.owner_id == current_user.id
          )

      # 按学科筛选
      if subject:
          count_statement = count_statement.where(KnowledgePoint.subject == subject)
          statement = statement.where(KnowledgePoint.subject == subject)

      # 按学段筛选
      if grade_level:
          count_statement = count_statement.where(
              KnowledgePoint.grade_level == grade_level
          )
          statement = statement.where(KnowledgePoint.grade_level == grade_level)

      # 按名称模糊搜索
      if search:
          count_statement = count_statement.where(
              col(KnowledgePoint.name).contains(search)
          )
          statement = statement.where(col(KnowledgePoint.name).contains(search))

      count = session.exec(count_statement).one()
      statement = (
          statement.order_by(col(KnowledgePoint.created_at).desc())
          .offset(skip)
          .limit(limit)
      )
      knowledge_points = session.exec(statement).all()

      return KnowledgePointsPublic(
          data=[
              KnowledgePointPublic.model_validate(kp) for kp in knowledge_points
          ],
          count=count,
      )


@router.get("/{id}", response_model=KnowledgePointPublic)
def read_knowledge_point(
      id: uuid.UUID, session: SessionDep, current_user: CurrentUser
  ) -> Any:
      """获取单个知识点详情"""
      kp = session.get(KnowledgePoint, id)
      if not kp:
          raise HTTPException(status_code=404, detail="知识点不存在")
      if not current_user.is_superuser and kp.owner_id != current_user.id:
          raise HTTPException(status_code=403, detail="无权访问")
      return kp

@router.post("/", response_model=KnowledgePointPublic)
def create_knowledge_point(
      *, session: SessionDep, current_user: CurrentUser, kp_in: KnowledgePointCreate
  ) -> Any:
      """创建新知识点"""
      kp = KnowledgePoint.model_validate(
          kp_in, update={"owner_id": current_user.id}
      )
      session.add(kp)
      session.commit()
      session.refresh(kp)
      return kp


@router.put("/{id}", response_model=KnowledgePointPublic)
def update_knowledge_point(
      *,
      session: SessionDep,
      current_user: CurrentUser,
      id: uuid.UUID,
      kp_in: KnowledgePointUpdate,
  ) -> Any:
      """更新知识点"""
      kp = session.get(KnowledgePoint, id)
      if not kp:
          raise HTTPException(status_code=404, detail="知识点不存在")
      if not current_user.is_superuser and kp.owner_id != current_user.id:
          raise HTTPException(status_code=403, detail="无权修改")
      update_dict = kp_in.model_dump(exclude_unset=True)
      kp.sqlmodel_update(update_dict)
      session.add(kp)
      session.commit()
      session.refresh(kp)
      return kp


@router.delete("/{id}")
def delete_knowledge_point(
      id: uuid.UUID, session: SessionDep, current_user: CurrentUser
  ) -> dict:
      """删除知识点（级联删除关联的关系）"""
      kp = session.get(KnowledgePoint, id)
      if not kp:
          raise HTTPException(status_code=404, detail="知识点不存在")
      if not current_user.is_superuser and kp.owner_id != current_user.id:
          raise HTTPException(status_code=403, detail="无权删除")
      session.delete(kp)
      session.commit()
      return {"message": "知识点已删除"}


  # ==================== 知识点关系 ====================

@router.post("/{id}/relations", response_model=KnowledgeRelationPublic)
def create_knowledge_relation(
      *,
      session: SessionDep,
      current_user: CurrentUser,
      id: uuid.UUID,
      relation_in: KnowledgeRelationCreate,
  ) -> Any:
      """为知识点创建关系（边）"""
      # 验证源知识点存在且有权限
      source_kp = session.get(KnowledgePoint, id)
      if not source_kp:
          raise HTTPException(status_code=404, detail="源知识点不存在")
      if not current_user.is_superuser and source_kp.owner_id != current_user.id:
          raise HTTPException(status_code=403, detail="无权操作")

      # 验证目标知识点存在
      target_kp = session.get(KnowledgePoint, relation_in.target_id)
      if not target_kp:
          raise HTTPException(status_code=404, detail="目标知识点不存在")

      # 检查是否已存在相同关系
      existing = session.exec(
          select(KnowledgeRelation).where(
              KnowledgeRelation.source_id == id,
              KnowledgeRelation.target_id == relation_in.target_id,
              KnowledgeRelation.relation_type == relation_in.relation_type,
          )
      ).first()
      if existing:
          raise HTTPException(status_code=400, detail="该关系已存在")

      relation = KnowledgeRelation(
          source_id=id,
          target_id=relation_in.target_id,
          relation_type=relation_in.relation_type,
      )
      session.add(relation)
      session.commit()
      session.refresh(relation)
      return relation


@router.get("/{id}/relations", response_model=list[KnowledgeRelationPublic])
def read_knowledge_relations(
      id: uuid.UUID, session: SessionDep, current_user: CurrentUser
  ) -> Any:
      """获取某知识点的所有关系（出边和入边）"""
      kp = session.get(KnowledgePoint, id)
      if not kp:
          raise HTTPException(status_code=404, detail="知识点不存在")

      # 获取出边
      outgoing = session.exec(
          select(KnowledgeRelation).where(KnowledgeRelation.source_id == id)
      ).all()
      # 获取入边
      incoming = session.exec(
          select(KnowledgeRelation).where(KnowledgeRelation.target_id == id)
      ).all()

      return outgoing + incoming


@router.delete("/{id}/relations/{relation_id}")
def delete_knowledge_relation(
      id: uuid.UUID,
      relation_id: uuid.UUID,
      session: SessionDep,
      current_user: CurrentUser,
  ) -> dict:
      """删除知识点关系"""
      relation = session.get(KnowledgeRelation, relation_id)
      if not relation:
          raise HTTPException(status_code=404, detail="关系不存在")
      if relation.source_id != id and relation.target_id != id:
          raise HTTPException(status_code=400, detail="关系不属于该知识点")
      # 检查权限：关系的源知识点所有者
      source_kp = session.get(KnowledgePoint, relation.source_id)
      if not current_user.is_superuser and source_kp.owner_id != current_user.id:
          raise HTTPException(status_code=403, detail="无权删除")
      session.delete(relation)
      session.commit()
      return {"message": "关系已删除"}


# ==================== 子图查询 ====================


@router.get("/{id}/subgraph", response_model=SubgraphResponse)
def get_knowledge_subgraph(
    id: uuid.UUID,
    session: SessionDep,
    current_user: CurrentUser,
    depth: int = 2,
) -> Any:
    """获取以某知识点为中心的子图"""
    kp = session.get(KnowledgePoint, id)
    if not kp:
        raise HTTPException(status_code=404, detail="知识点不存在")

    visited_nodes: set[str] = {str(id)}
    visited_edges: list[SubgraphEdge] = []
    current_layer = [id]

    for _ in range(depth):
        next_layer: list[uuid.UUID] = []
        for node_id in current_layer:
            for rel in session.exec(select(KnowledgeRelation).where(
                KnowledgeRelation.source_id == node_id
            )).all():
                if not any(e.source_id == str(rel.source_id) and e.target_id == str(rel.target_id) for e in visited_edges):
                    visited_edges.append(SubgraphEdge(
                        source_id=str(rel.source_id), target_id=str(rel.target_id),
                        relation_type=rel.relation_type.value))
                if str(rel.target_id) not in visited_nodes:
                    visited_nodes.add(str(rel.target_id))
                    next_layer.append(rel.target_id)
            for rel in session.exec(select(KnowledgeRelation).where(
                KnowledgeRelation.target_id == node_id
            )).all():
                if str(rel.source_id) not in visited_nodes:
                    visited_nodes.add(str(rel.source_id))
                    next_layer.append(rel.source_id)
        current_layer = next_layer
        if not current_layer:
            break

    node_uuids = [uuid.UUID(nid) for nid in visited_nodes]
    nodes = session.exec(select(KnowledgePoint).where(col(KnowledgePoint.id).in_(node_uuids))).all()
    return SubgraphResponse(
        nodes=[{"id": str(n.id), "name": n.name, "subject": n.subject, "description": n.description or ""} for n in nodes],
        edges=visited_edges,
    )


# ==================== 一键生成教案骨架 ====================


@router.post("/{id}/generate-lesson-plan", response_model=LessonPlanCreate)
def generate_lesson_plan_skeleton(
    id: uuid.UUID,
    session: SessionDep,
    current_user: CurrentUser,
) -> Any:
    """基于知识点一键生成教案骨架"""
    kp = session.get(KnowledgePoint, id)
    if not kp:
        raise HTTPException(status_code=404, detail="知识点不存在")

    related_ids = [kp.id]
    for rel_type in [RelationType.PREREQUISITE, RelationType.CONTAINS, RelationType.RELATED]:
        for rel in session.exec(select(KnowledgeRelation).where(
            KnowledgeRelation.source_id == id,
            KnowledgeRelation.relation_type == rel_type,
        )).all():
            if rel.target_id not in related_ids:
                related_ids.append(rel.target_id)

    return LessonPlanCreate(
        title=f"{kp.name}教学方案",
        subject=kp.subject,
        grade_level=kp.grade_level,
        teaching_objectives=f"理解{kp.name}的基本概念；{kp.description or ''}",
        teaching_process="一、导入新课\n\n二、知识讲解\n\n三、例题分析\n\n四、课堂练习\n\n五、总结归纳",
        knowledge_point_ids=[str(rid) for rid in related_ids],
    )