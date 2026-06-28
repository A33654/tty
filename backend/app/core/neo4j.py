from app.core.config import settings

try:
    from neo4j import GraphDatabase, Driver
    _neo4j_available = True
except ImportError:
    _neo4j_available = False
    GraphDatabase = None  # type: ignore
    Driver = None  # type: ignore

_driver: "Driver | None" = None


def get_neo4j_driver() -> "Driver":
    """获取 Neo4j 驱动单例"""
    if not _neo4j_available:
        raise RuntimeError("neo4j 驱动未安装，请运行: pip install neo4j")
    global _driver
    if _driver is None:
        _driver = GraphDatabase.driver(
            settings.NEO4J_URI,
            auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD),
        )
    return _driver


def close_neo4j_driver() -> None:
    """关闭 Neo4j 驱动"""
    global _driver
    if _driver is not None:
        _driver.close()
        _driver = None


def init_neo4j_constraints(driver: Driver) -> None:
    """初始化 Neo4j 约束和索引"""
    with driver.session() as session:
        # 知识点唯一约束
        session.run(
            "CREATE CONSTRAINT knowledge_point_id IF NOT EXISTS "
            "FOR (kp:KnowledgePoint) REQUIRE kp.id IS UNIQUE"
        )
        # 知识点名称索引
        session.run(
            "CREATE INDEX knowledge_point_name IF NOT EXISTS "
            "FOR (kp:KnowledgePoint) ON (kp.name)"
        )


def sync_knowledge_point_to_neo4j(
    driver: Driver, kp_id: str, name: str, subject: str, description: str | None
) -> None:
    """将知识点同步到 Neo4j（创建或更新节点）"""
    with driver.session() as session:
        session.run(
            """
            MERGE (kp:KnowledgePoint {id: $id})
            SET kp.name = $name,
                kp.subject = $subject,
                kp.description = $description
            """,
            id=kp_id,
            name=name,
            subject=subject,
            description=description or "",
        )


def delete_knowledge_point_from_neo4j(driver: Driver, kp_id: str) -> None:
    """从 Neo4j 删除知识点节点及其所有关系"""
    with driver.session() as session:
        session.run(
            "MATCH (kp:KnowledgePoint {id: $id}) DETACH DELETE kp",
            id=kp_id,
        )


def create_relation_in_neo4j(
    driver: Driver,
    source_id: str,
    target_id: str,
    relation_type: str,
) -> None:
    """在 Neo4j 中创建知识点关系"""
    with driver.session() as session:
        session.run(
            """
            MATCH (a:KnowledgePoint {id: $source_id})
            MATCH (b:KnowledgePoint {id: $target_id})
            MERGE (a)-[r:RELATES {type: $relation_type}]->(b)
            """,
            source_id=source_id,
            target_id=target_id,
            relation_type=relation_type,
        )


def delete_relation_from_neo4j(
    driver: Driver, source_id: str, target_id: str
) -> None:
    """从 Neo4j 删除知识点关系"""
    with driver.session() as session:
        session.run(
            """
            MATCH (a:KnowledgePoint {id: $source_id})-[r]->(b:KnowledgePoint {id: $target_id})
            DELETE r
            """,
            source_id=source_id,
            target_id=target_id,
        )


def get_subgraph_from_neo4j(
    driver: Driver, center_id: str, depth: int = 2
) -> tuple[list[dict], list[dict]]:
    """使用 Cypher 查询子图（比 SQL BFS 高效得多）"""
    with driver.session() as session:
        result = session.run(
            """
            MATCH (center:KnowledgePoint {id: $center_id})
            CALL apoc.path.subgraphAll(center, {
                relationshipFilter: "RELATES>",
                maxLevel: $depth
            })
            YIELD nodes, relationships
            RETURN nodes, relationships
            """,
            center_id=center_id,
            depth=depth,
        )
        record = result.single()
        if record is None:
            return [], []

        nodes = [
            {
                "id": n["id"],
                "name": n["name"],
                "subject": n["subject"],
                "description": n.get("description", ""),
            }
            for n in record["nodes"]
        ]
        edges = [
            {
                "source_id": r.start_node["id"],
                "target_id": r.end_node["id"],
                "relation_type": r["type"],
            }
            for r in record["relationships"]
        ]
        return nodes, edges
